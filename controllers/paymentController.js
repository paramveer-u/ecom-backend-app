const ApiError = require('../utils/ApiError');
const { createOrderRecord } = require('../services/orderService');
const {
  verifyCheckoutSignature,
  verifyWebhookSignature,
  createRazorpayPaymentOrder,
  finalizeSuccessfulRazorpayPayment,
  markPaymentFailed,
} = require('../services/paymentService');
const { getRazorpayInstance } = require('../config/razorpay');
const crypto = require('crypto');

/**
 * POST /api/payments/create-order
 * Accepts either an existing pending orderId OR checkout payload (addressId + optional items)
 * so the backend atomically computes totals from MySQL, creates a Pending order, and creates a Razorpay order.
 */
const createPaymentOrder = async (req, res, next) => {
  try {
    let orderId = req.body.orderId ? Number(req.body.orderId) : null;

    if (!orderId) {
      const { addressId, items = null, notes = null } = req.body;
      if (!addressId) {
        throw new ApiError(400, 'Either orderId or addressId is required.');
      }
      const created = await createOrderRecord({
        userId: req.user.id,
        addressId: Number(addressId),
        paymentMethod: 'RAZORPAY',
        directItems: items,
        notes,
      });
      orderId = created.orderId;
    }

    const rzpPayload = await createRazorpayPaymentOrder({
      orderId,
      userId: req.user.id,
    });

    res.status(201).json({
      success: true,
      message: 'Razorpay order initialized.',
      data: rzpPayload,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/payments/verify
 * Verifies Razorpay signature using RAZORPAY_KEY_SECRET and confirms order + deducts stock atomically.
 */
const verifyPayment = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    const isValid = verifyCheckoutSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!isValid) {
      await markPaymentFailed({
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
      });
      throw new ApiError(400, 'Payment signature verification failed.');
    }

    const result = await finalizeSuccessfulRazorpayPayment({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      expectedUserId: req.user.id,
    });

    res.json({
      success: true,
      message: result.alreadyProcessed
        ? 'Payment already verified.'
        : 'Payment verified and order confirmed.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/payments/simulate-success
 * Development-only sandbox completion when real Razorpay keys are not configured.
 */
const simulateTestPayment = async (req, res, next) => {
  try {
    if (getRazorpayInstance() || process.env.NODE_ENV === 'production') {
      throw new ApiError(403, 'Simulated payments are disabled when live/test Razorpay credentials are configured.');
    }

    const { razorpay_order_id } = req.body;
    const simulatedPaymentId = `pay_test_${crypto.randomBytes(7).toString('hex')}`;
    const simulatedSignature = `sig_test_${crypto.randomBytes(12).toString('hex')}`;

    const result = await finalizeSuccessfulRazorpayPayment({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: simulatedPaymentId,
      razorpaySignature: simulatedSignature,
      expectedUserId: req.user.id,
      rawPayload: { simulated: true, method: 'sandbox' },
    });

    res.json({
      success: true,
      message: 'Test payment completed and order confirmed.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/payments/failure
 * Records a client-reported Razorpay payment failure/cancellation for an unpaid pending order.
 */
const recordPaymentFailure = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id = null } = req.body;
    if (razorpay_order_id) {
      await markPaymentFailed({
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
      });
    }
    res.json({ success: true, message: 'Payment failure recorded.' });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/payments/webhook
 * Must receive raw Buffer body. Verifies X-Razorpay-Signature against RAZORPAY_WEBHOOK_SECRET
 * and processes payment.captured / payment.failed idempotently.
 */
const handleWebhook = async (req, res, next) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    if (!signature || !Buffer.isBuffer(req.body)) {
      throw new ApiError(400, 'Invalid webhook request.');
    }

    const isAuthentic = verifyWebhookSignature(req.body, signature);
    if (!isAuthentic) {
      throw new ApiError(400, 'Invalid Razorpay webhook signature.');
    }

    const event = JSON.parse(req.body.toString('utf8'));
    const eventType = event.event;
    const webhookEventId = req.headers['x-razorpay-event-id'] || `${eventType}:${event.created_at}:${event.payload?.payment?.entity?.id || ''}`;
    const paymentEntity = event.payload?.payment?.entity;

    if (eventType === 'payment.captured' && paymentEntity) {
      await finalizeSuccessfulRazorpayPayment({
        razorpayOrderId: paymentEntity.order_id,
        razorpayPaymentId: paymentEntity.id,
        webhookEventId,
        rawPayload: event,
      });
    } else if (eventType === 'payment.failed' && paymentEntity) {
      await markPaymentFailed({
        razorpayOrderId: paymentEntity.order_id,
        razorpayPaymentId: paymentEntity.id,
        webhookEventId,
        rawPayload: event,
      });
    }

    res.json({ status: 'ok' });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createPaymentOrder,
  verifyPayment,
  simulateTestPayment,
  recordPaymentFailure,
  handleWebhook,
};
