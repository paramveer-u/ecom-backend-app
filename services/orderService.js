const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');
const { deductStockForOrder, restoreStockForOrder } = require('./inventoryService');

const FREE_DELIVERY_THRESHOLD = 999;
const STANDARD_DELIVERY_FEE = 99;

const generateOrderNumber = () => {
  const now = new Date();
  const y = now.getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `EM-${y}-${rand}`;
};

/**
 * Computes authoritative totals from live MySQL product rows.
 */
const resolveOrderItemsAndTotals = async (conn, userId, directItems = null) => {
  let requested = [];

  if (Array.isArray(directItems) && directItems.length > 0) {
    requested = directItems.map((i) => ({
      productId: Number(i.productId || i.product_id),
      quantity: Number(i.quantity),
    }));
  } else {
    const [cartRows] = await conn.query(
      `SELECT ci.product_id AS productId, ci.quantity
       FROM carts c
       JOIN cart_items ci ON ci.cart_id = c.id
       WHERE c.user_id = ?`,
      [userId]
    );
    requested = cartRows;
  }

  if (!requested.length) {
    throw new ApiError(400, 'Your cart is empty. Add items before checking out.');
  }

  // Merge duplicate productIds if passed directly
  const qtyByProduct = new Map();
  for (const item of requested) {
    if (!Number.isInteger(item.productId) || item.productId <= 0) {
      throw new ApiError(400, 'Invalid product in checkout items.');
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new ApiError(400, 'Item quantity must be at least 1.');
    }
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
  }

  const productIds = Array.from(qtyByProduct.keys());
  const placeholders = productIds.map(() => '?').join(',');
  const [products] = await conn.query(
    `SELECT p.id, p.name, p.sku, p.price, p.original_price, p.stock_quantity, p.is_active,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
     FROM products p
     WHERE p.id IN (${placeholders})
     FOR UPDATE`,
    productIds
  );

  if (products.length !== productIds.length) {
    throw new ApiError(404, 'One or more selected products could not be found.');
  }

  let subtotal = 0;
  let originalSubtotal = 0;
  const resolvedItems = [];

  for (const product of products) {
    const qty = qtyByProduct.get(product.id);
    if (!product.is_active) {
      throw new ApiError(400, `"${product.name}" is currently unavailable.`);
    }
    if (product.stock_quantity < qty) {
      throw new ApiError(
        400,
        `Insufficient stock for "${product.name}". Only ${product.stock_quantity} left.`
      );
    }

    const unitPrice = Number(product.price);
    const origPrice = Number(product.original_price);
    const lineTotal = Number((unitPrice * qty).toFixed(2));
    subtotal += lineTotal;
    originalSubtotal += Number((origPrice * qty).toFixed(2));

    resolvedItems.push({
      product_id: product.id,
      product_name: product.name,
      product_sku: product.sku,
      product_image: product.primary_image || null,
      unit_price: unitPrice,
      original_price: origPrice,
      quantity: qty,
      line_total: lineTotal,
    });
  }

  subtotal = Number(subtotal.toFixed(2));
  const savings = Number(Math.max(0, originalSubtotal - subtotal).toFixed(2));
  const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
  const totalAmount = Number((subtotal + deliveryFee).toFixed(2));

  return {
    items: resolvedItems,
    subtotal,
    savings,
    deliveryFee,
    totalAmount,
  };
};

/**
 * Resolves shipping address owned by userId.
 */
const resolveUserAddress = async (conn, userId, addressId) => {
  const [rows] = await conn.query(
    'SELECT * FROM addresses WHERE id = ? AND user_id = ? LIMIT 1',
    [addressId, userId]
  );
  if (rows.length === 0) {
    throw new ApiError(404, 'Selected delivery address was not found.');
  }
  return rows[0];
};

/**
 * Creates a pending/confirmed order inside a MySQL transaction.
 * For COD: deducts stock immediately, creates COD payment record, clears cart.
 * For RAZORPAY: creates Pending order without deducting stock yet (deducted upon verification).
 */
const createOrderRecord = async ({ userId, addressId, paymentMethod, directItems = null, notes = null }) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const address = await resolveUserAddress(conn, userId, addressId);
    const { items, subtotal, deliveryFee, totalAmount } = await resolveOrderItemsAndTotals(
      conn,
      userId,
      directItems
    );

    const orderNumber = generateOrderNumber();
    const initialOrderStatus = paymentMethod === 'COD' ? 'Confirmed' : 'Pending';
    const initialPaymentStatus = 'PENDING';

    const [orderRes] = await conn.query(
      `INSERT INTO orders (
        order_number, user_id, address_id,
        shipping_name, shipping_phone, shipping_address_line1, shipping_address_line2,
        shipping_city, shipping_state, shipping_postal_code, shipping_country,
        subtotal, discount_amount, delivery_fee, total_amount,
        payment_method, payment_status, order_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        userId,
        address.id,
        address.full_name,
        address.phone,
        address.address_line1,
        address.address_line2 || null,
        address.city,
        address.state,
        address.postal_code,
        address.country || 'India',
        subtotal,
        0.0,
        deliveryFee,
        totalAmount,
        paymentMethod,
        initialPaymentStatus,
        initialOrderStatus,
        notes || null,
      ]
    );

    const orderId = orderRes.insertId;

    for (const item of items) {
      await conn.query(
        `INSERT INTO order_items
         (order_id, product_id, product_name, product_sku, product_image, unit_price, original_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          item.product_id,
          item.product_name,
          item.product_sku,
          item.product_image,
          item.unit_price,
          item.original_price,
          item.quantity,
          item.line_total,
        ]
      );
    }

    if (paymentMethod === 'COD') {
      await deductStockForOrder(conn, orderId, items, userId);

      await conn.query(
        `INSERT INTO payments (order_id, user_id, payment_gateway, amount, currency, status)
         VALUES (?, ?, 'COD', ?, 'INR', 'COD_PENDING')`,
        [orderId, userId, totalAmount]
      );

      // Clear cart if checkout came from cart
      if (!Array.isArray(directItems) || directItems.length === 0) {
        await conn.query(
          `DELETE ci FROM cart_items ci
           JOIN carts c ON c.id = ci.cart_id
           WHERE c.user_id = ?`,
          [userId]
        );
      }
    }

    await conn.commit();

    return {
      orderId,
      orderNumber,
      subtotal,
      deliveryFee,
      totalAmount,
      paymentMethod,
      paymentStatus: initialPaymentStatus,
      orderStatus: initialOrderStatus,
      items,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

const CANCELLABLE_STATUSES = new Set(['Pending', 'Confirmed', 'Processing']);

const cancelOrderWithTransaction = async ({ orderId, userId = null, isAdmin = false, reason = 'Cancelled by customer' }) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [orders] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (orders.length === 0) {
      throw new ApiError(404, 'Order not found.');
    }

    const order = orders[0];
    if (!isAdmin && order.user_id !== userId) {
      throw new ApiError(403, 'You are not authorized to cancel this order.');
    }

    if (order.order_status === 'Cancelled') {
      throw new ApiError(400, 'Order is already cancelled.');
    }

    if (!isAdmin && !CANCELLABLE_STATUSES.has(order.order_status)) {
      throw new ApiError(
        400,
        `Orders in "${order.order_status}" status cannot be cancelled.`
      );
    }

    if (isAdmin && order.order_status === 'Delivered') {
      throw new ApiError(400, 'Delivered orders cannot be cancelled.');
    }

    const [items] = await conn.query('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
    await restoreStockForOrder(conn, orderId, items, userId || order.user_id, reason);

    const nextPaymentStatus = order.payment_status === 'PAID' ? 'REFUNDED' : order.payment_status;
    await conn.query(
      `UPDATE orders
       SET order_status = 'Cancelled', payment_status = ?, cancellation_reason = ?
       WHERE id = ?`,
      [nextPaymentStatus, reason, orderId]
    );

    if (order.payment_status === 'PAID') {
      await conn.query(
        "UPDATE payments SET status = 'REFUNDED' WHERE order_id = ? AND status = 'CAPTURED'",
        [orderId]
      );
    }

    await conn.commit();
    return { orderId, orderStatus: 'Cancelled', paymentStatus: nextPaymentStatus };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

module.exports = {
  FREE_DELIVERY_THRESHOLD,
  STANDARD_DELIVERY_FEE,
  createOrderRecord,
  cancelOrderWithTransaction,
};
