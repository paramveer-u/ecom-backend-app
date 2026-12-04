const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');
const { createOrderRecord, cancelOrderWithTransaction } = require('../services/orderService');
const { notifyOrderPlaced, notifyOrderStatusChange } = require('../services/emailService');

const createOrder = async (req, res, next) => {
  try {
    const { addressId, paymentMethod, items = null, notes = null } = req.body;
    const order = await createOrderRecord({
      userId: req.user.id,
      addressId: Number(addressId),
      paymentMethod,
      directItems: items,
      notes,
    });

    notifyOrderPlaced({ orderId: order.orderId });

    res.status(201).json({
      success: true,
      message:
        paymentMethod === 'COD'
          ? 'Order placed successfully with Cash on Delivery.'
          : 'Order initialized. Complete payment to confirm.',
      data: order,
    });
  } catch (err) {
    next(err);
  }
};

const getMyOrders = async (req, res, next) => {
  try {
    const [orders] = await pool.query(
      `SELECT o.*,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT oi.product_image FROM order_items oi WHERE oi.order_id = o.id LIMIT 1) AS preview_image,
              (SELECT oi.product_name FROM order_items oi WHERE oi.order_id = o.id LIMIT 1) AS preview_product_name
       FROM orders o
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );

    res.json({ success: true, data: orders });
  } catch (err) {
    next(err);
  }
};

const getOrderById = async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    const [orders] = await pool.query('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
    if (orders.length === 0) {
      throw new ApiError(404, 'Order not found.');
    }

    const order = orders[0];
    if (order.user_id !== req.user.id && req.user.role !== 'ADMIN') {
      throw new ApiError(403, 'You are not authorized to view this order.');
    }

    const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
    const [payments] = await pool.query(
      'SELECT id, payment_gateway, razorpay_order_id, razorpay_payment_id, amount, currency, status, paid_at, created_at FROM payments WHERE order_id = ? ORDER BY created_at DESC',
      [orderId]
    );

    res.json({
      success: true,
      data: {
        ...order,
        items,
        payments,
      },
    });
  } catch (err) {
    next(err);
  }
};

const cancelOrder = async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    const reason = req.body.reason || 'Cancelled by customer';
    const result = await cancelOrderWithTransaction({
      orderId,
      userId: req.user.id,
      isAdmin: req.user.role === 'ADMIN',
      reason,
    });

    notifyOrderStatusChange({ orderId, newStatus: 'Cancelled' });

    res.json({
      success: true,
      message: 'Order cancelled successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createOrder,
  getMyOrders,
  getOrderById,
  cancelOrder,
};
