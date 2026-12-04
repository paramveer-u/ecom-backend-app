const crypto = require('crypto');
const { pool } = require('../config/db');
const { getRazorpayInstance } = require('../config/razorpay');
const ApiError = require('../utils/ApiError');
const { deductStockForOrder } = require('./inventoryService');
const { notifyPaymentSuccess } = require('./emailService');

const timingSafeEqualHex = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
};

const verifyCheckoutSignature = ({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    throw new ApiError(500, 'Razorpay secret is not configured on the server.');
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  return timingSafeEqualHex(expected, razorpaySignature);
};

const verifyWebhookSignature = (rawBodyBuffer, signatureHeader) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new ApiError(500, 'Razorpay webhook secret is not configured on the server.');
  }
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBodyBuffer)
    .digest('hex');
  return timingSafeEqualHex(expected, signatureHeader);
};

/**
 * Creates a Razorpay order for an existing pending ElectroMart order.
 */
const createRazorpayPaymentOrder = async ({ orderId, userId }) => {
  const razorpay = getRazorpayInstance();
  const isSandboxMode = !razorpay;

  if (isSandboxMode && process.env.NODE_ENV === 'production') {
    throw new ApiError(
      503,
      'Razorpay credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the server.'
    );
  }

  const [orders] = await pool.query(
    'SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1',
    [orderId, userId]
  );

  if (orders.length === 0) {
    throw new ApiError(404, 'Order not found.');
  }

  const order = orders[0];
  if (order.payment_method !== 'RAZORPAY') {
    throw new ApiError(400, 'This order is not configured for Razorpay online payment.');
  }
  if (order.payment_status === 'PAID') {
    throw new ApiError(400, 'This order has already been paid.');
  }
  if (order.order_status === 'Cancelled') {
    throw new ApiError(400, 'Cannot initiate payment for a cancelled order.');
  }

  // Reuse existing CREATED Razorpay order if one already exists
  const [existingPayments] = await pool.query(
    "SELECT * FROM payments WHERE order_id = ? AND payment_gateway = 'RAZORPAY' AND status = 'CREATED' LIMIT 1",
    [orderId]
  );

  if (existingPayments.length > 0 && existingPayments[0].razorpay_order_id) {
    return {
      orderId: order.id,
      orderNumber: order.order_number,
      razorpayOrderId: existingPayments[0].razorpay_order_id,
      amount: Math.round(Number(order.total_amount) * 100),
      currency: 'INR',
      keyId: isSandboxMode ? 'rzp_test_sandbox' : process.env.RAZORPAY_KEY_ID,
      simulated: isSandboxMode,
    };
  }

  const amountPaise = Math.round(Number(order.total_amount) * 100);
  const rzpOrder = isSandboxMode
    ? {
        id: `order_test_${crypto.randomBytes(7).toString('hex')}`,
        amount: amountPaise,
        currency: 'INR',
        receipt: order.order_number,
        status: 'created',
        simulated: true,
      }
    : await razorpay.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: order.order_number,
        notes: {
          electromart_order_id: String(order.id),
          electromart_order_number: order.order_number,
          user_id: String(userId),
        },
      });

  await pool.query(
    `INSERT INTO payments (order_id, user_id, payment_gateway, razorpay_order_id, amount, currency, status, raw_response)
     VALUES (?, ?, 'RAZORPAY', ?, ?, ?, 'CREATED', ?)`,
    [order.id, userId, rzpOrder.id, order.total_amount, 'INR', JSON.stringify(rzpOrder)]
  );

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    razorpayOrderId: rzpOrder.id,
    amount: rzpOrder.amount,
    currency: rzpOrder.currency,
    keyId: isSandboxMode ? 'rzp_test_sandbox' : process.env.RAZORPAY_KEY_ID,
    simulated: isSandboxMode,
  };
};

/**
 * Atomically marks a Razorpay payment captured, confirms the order,
 * deducts stock once, and clears the customer's cart. Idempotent.
 */
const finalizeSuccessfulRazorpayPayment = async ({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  webhookEventId = null,
  rawPayload = null,
  expectedUserId = null,
}) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    if (webhookEventId) {
      const [dupEvents] = await conn.query(
        'SELECT id FROM payments WHERE webhook_event_id = ? LIMIT 1',
        [webhookEventId]
      );
      if (dupEvents.length > 0) {
        await conn.commit();
        return { alreadyProcessed: true };
      }
    }

    const [paymentRows] = await conn.query(
      'SELECT * FROM payments WHERE razorpay_order_id = ? FOR UPDATE',
      [razorpayOrderId]
    );

    if (paymentRows.length === 0) {
      throw new ApiError(404, 'Matching payment record not found for Razorpay order.');
    }

    const payment = paymentRows[0];
    if (expectedUserId && payment.user_id !== expectedUserId) {
      throw new ApiError(403, 'Unauthorized payment verification request.');
    }

    const [orderRows] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [
      payment.order_id,
    ]);
    if (orderRows.length === 0) {
      throw new ApiError(404, 'Order record missing.');
    }

    const order = orderRows[0];

    // Idempotent exit if already marked PAID / CAPTURED
    if (order.payment_status === 'PAID' || payment.status === 'CAPTURED') {
      if (webhookEventId && !payment.webhook_event_id) {
        await conn.query('UPDATE payments SET webhook_event_id = ? WHERE id = ?', [
          webhookEventId,
          payment.id,
        ]);
      }
      await conn.commit();
      return {
        alreadyProcessed: true,
        orderId: order.id,
        orderNumber: order.order_number,
        paymentStatus: order.payment_status,
        orderStatus: order.order_status,
      };
    }

    // Deduct stock safely inside the same transaction
    const [items] = await conn.query('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
    await deductStockForOrder(conn, order.id, items, order.user_id);

    await conn.query(
      `UPDATE payments
       SET razorpay_payment_id = ?,
           razorpay_signature = COALESCE(?, razorpay_signature),
           webhook_event_id = COALESCE(?, webhook_event_id),
           status = 'CAPTURED',
           raw_response = COALESCE(?, raw_response),
           paid_at = NOW()
       WHERE id = ?`,
      [
        razorpayPaymentId,
        razorpaySignature,
        webhookEventId,
        rawPayload ? JSON.stringify(rawPayload) : null,
        payment.id,
      ]
    );

    await conn.query(
      `UPDATE orders
       SET payment_status = 'PAID', order_status = 'Confirmed'
       WHERE id = ?`,
      [order.id]
    );

    // Clear user's cart items upon confirmed online payment
    await conn.query(
      `DELETE ci FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       WHERE c.user_id = ?`,
      [order.user_id]
    );

    await conn.commit();

    notifyPaymentSuccess({ orderId: order.id, paymentId: razorpayPaymentId });

    return {
      alreadyProcessed: false,
      orderId: order.id,
      orderNumber: order.order_number,
      paymentStatus: 'PAID',
      orderStatus: 'Confirmed',
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

const markPaymentFailed = async ({ razorpayOrderId, razorpayPaymentId = null, webhookEventId = null, rawPayload = null }) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [paymentRows] = await conn.query(
      'SELECT * FROM payments WHERE razorpay_order_id = ? FOR UPDATE',
      [razorpayOrderId]
    );
    if (paymentRows.length === 0) {
      await conn.commit();
      return;
    }

    const payment = paymentRows[0];
    if (payment.status === 'CAPTURED') {
      await conn.commit();
      return;
    }

    await conn.query(
      `UPDATE payments
       SET status = 'FAILED',
           razorpay_payment_id = COALESCE(?, razorpay_payment_id),
           webhook_event_id = COALESCE(?, webhook_event_id),
           raw_response = COALESCE(?, raw_response)
       WHERE id = ?`,
      [
        razorpayPaymentId,
        webhookEventId,
        rawPayload ? JSON.stringify(rawPayload) : null,
        payment.id,
      ]
    );

    await conn.query(
      "UPDATE orders SET payment_status = 'FAILED' WHERE id = ? AND payment_status = 'PENDING'",
      [payment.order_id]
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

module.exports = {
  verifyCheckoutSignature,
  verifyWebhookSignature,
  createRazorpayPaymentOrder,
  finalizeSuccessfulRazorpayPayment,
  markPaymentFailed,
};
