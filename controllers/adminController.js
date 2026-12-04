const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');
const { adjustStockWithConn } = require('../services/inventoryService');
const { cancelOrderWithTransaction } = require('../services/orderService');
const { recalculateProductRating } = require('./reviewController');
const { notifyOrderStatusChange } = require('../services/emailService');

const getDashboard = async (_req, res, next) => {
  try {
    const validRevenueFilter = "order_status != 'Cancelled' AND (payment_status = 'PAID' OR payment_method = 'COD')";

    const [[revenueRow]] = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0) AS total_revenue,
              COALESCE(AVG(total_amount), 0) AS avg_order_value
       FROM orders WHERE ${validRevenueFilter}`
    );
    const [[dailyRow]] = await pool.query(
      `SELECT COALESCE(SUM(CASE WHEN ${validRevenueFilter} THEN total_amount ELSE 0 END), 0) AS daily_revenue,
              COUNT(*) AS orders_today
       FROM orders WHERE DATE(created_at) = CURDATE()`
    );
    const [[monthlyRow]] = await pool.query(
      `SELECT COALESCE(SUM(CASE WHEN ${validRevenueFilter} THEN total_amount ELSE 0 END), 0) AS monthly_revenue,
              COUNT(*) AS orders_this_month
       FROM orders WHERE YEAR(created_at) = YEAR(CURDATE()) AND MONTH(created_at) = MONTH(CURDATE())`
    );
    const [[yearlyRow]] = await pool.query(
      `SELECT COALESCE(SUM(CASE WHEN ${validRevenueFilter} THEN total_amount ELSE 0 END), 0) AS yearly_revenue,
              COUNT(*) AS orders_this_year
       FROM orders WHERE YEAR(created_at) = YEAR(CURDATE())`
    );
    const [[deliveredTodayRow]] = await pool.query(
      `SELECT COUNT(*) AS delivered_today_count,
              COALESCE(SUM(total_amount), 0) AS delivered_today_revenue
       FROM orders
       WHERE order_status = 'Delivered' AND DATE(updated_at) = CURDATE()`
    );
    const [[ordersSummaryRow]] = await pool.query(
      `SELECT COUNT(*) AS total_orders,
              SUM(CASE WHEN order_status = 'Pending' THEN 1 ELSE 0 END) AS pending_orders,
              SUM(CASE WHEN order_status IN ('Packed', 'Shipped', 'Out for Delivery') THEN 1 ELSE 0 END) AS in_transit_orders,
              SUM(CASE WHEN order_status = 'Delivered' THEN 1 ELSE 0 END) AS total_delivered,
              SUM(CASE WHEN order_status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_orders
       FROM orders`
    );
    const [[customersCountRow]] = await pool.query(
      "SELECT COUNT(*) AS total_customers FROM users WHERE role = 'CUSTOMER'"
    );
    const [[productsCountRow]] = await pool.query(
      'SELECT COUNT(*) AS total_products FROM products WHERE is_active = 1'
    );

    const [statusBreakdownRows] = await pool.query(
      `SELECT order_status, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS amount
       FROM orders
       GROUP BY order_status`
    );
    const orderStatusBreakdown = {};
    for (const row of statusBreakdownRows) {
      orderStatusBreakdown[row.order_status] = {
        count: Number(row.count),
        amount: Number(row.amount),
      };
    }

    const [lowStockProducts] = await pool.query(
      `SELECT p.id, p.name, p.sku, p.brand, p.stock_quantity, p.low_stock_threshold, p.price, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_active = 1 AND p.stock_quantity <= p.low_stock_threshold
       ORDER BY p.stock_quantity ASC
       LIMIT 10`
    );

    const [recentOrders] = await pool.query(
      `SELECT o.id, o.order_number, o.total_amount, o.payment_method, o.payment_status, o.order_status, o.created_at,
              u.full_name AS customer_name, u.email AS customer_email
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC
       LIMIT 8`
    );

    const [bestSellingProducts] = await pool.query(
      `SELECT p.id, p.name, p.brand, p.sku, p.price, p.stock_quantity, p.sales_count,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
       FROM products p
       WHERE p.is_active = 1
       ORDER BY p.sales_count DESC
       LIMIT 6`
    );

    const [dailyRevenueSeries] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
              DATE_FORMAT(created_at, '%d %b') AS label,
              COALESCE(SUM(total_amount), 0) AS revenue,
              COUNT(*) AS orders_count
       FROM orders
       WHERE order_status != 'Cancelled'
         AND created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d'), DATE_FORMAT(created_at, '%d %b')
       ORDER BY day ASC`
    );

    const [monthlyRevenue] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
              DATE_FORMAT(created_at, '%b %Y') AS label,
              COALESCE(SUM(total_amount), 0) AS revenue,
              COUNT(*) AS orders_count
       FROM orders
       WHERE order_status != 'Cancelled'
         AND created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m'), DATE_FORMAT(created_at, '%b %Y')
       ORDER BY month ASC`
    );

    const [yearlyRevenueSeries] = await pool.query(
      `SELECT YEAR(created_at) AS year_num,
              CAST(YEAR(created_at) AS CHAR) AS year,
              CAST(YEAR(created_at) AS CHAR) AS label,
              COALESCE(SUM(total_amount), 0) AS revenue,
              COUNT(*) AS orders_count
       FROM orders
       WHERE order_status != 'Cancelled'
       GROUP BY year_num, year, label
       ORDER BY year_num ASC`
    );

    res.json({
      success: true,
      data: {
        stats: {
          totalRevenue: Number(revenueRow.total_revenue),
          avgOrderValue: Math.round(Number(revenueRow.avg_order_value)),
          dailyRevenue: Number(dailyRow.daily_revenue),
          ordersToday: Number(dailyRow.orders_today),
          monthlyRevenueTotal: Number(monthlyRow.monthly_revenue),
          ordersThisMonth: Number(monthlyRow.orders_this_month),
          yearlyRevenueTotal: Number(yearlyRow.yearly_revenue),
          ordersThisYear: Number(yearlyRow.orders_this_year),
          deliveredTodayCount: Number(deliveredTodayRow.delivered_today_count),
          deliveredTodayRevenue: Number(deliveredTodayRow.delivered_today_revenue),
          totalOrders: Number(ordersSummaryRow.total_orders),
          pendingOrders: Number(ordersSummaryRow.pending_orders || 0),
          inTransitOrders: Number(ordersSummaryRow.in_transit_orders || 0),
          totalDelivered: Number(ordersSummaryRow.total_delivered || 0),
          cancelledOrders: Number(ordersSummaryRow.cancelled_orders || 0),
          totalCustomers: customersCountRow.total_customers,
          totalProducts: productsCountRow.total_products,
          lowStockCount: lowStockProducts.length,
        },
        orderStatusBreakdown,
        lowStockProducts,
        recentOrders,
        bestSellingProducts,
        dailyRevenueSeries,
        monthlyRevenue,
        yearlyRevenueSeries,
      },
    });
  } catch (err) {
    next(err);
  }
};

const getUsers = async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const params = [];
    let whereSql = "WHERE u.role = 'CUSTOMER'";
    if (search) {
      whereSql += ' AND (u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)';
      const term = `%${search}%`;
      params.push(term, term, term);
    }

    const [users] = await pool.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.created_at,
              COUNT(o.id) AS order_count,
              COALESCE(SUM(CASE WHEN o.order_status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0) AS total_spent
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id
       ${whereSql}
       GROUP BY u.id
       ORDER BY u.created_at DESC`,
      params
    );

    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
};

const getUserDetails = async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const [users] = await pool.query(
      'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (users.length === 0) {
      throw new ApiError(404, 'Customer not found.');
    }

    const [orders] = await pool.query(
      'SELECT id, order_number, total_amount, payment_method, payment_status, order_status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );

    const [addresses] = await pool.query('SELECT * FROM addresses WHERE user_id = ?', [userId]);

    res.json({
      success: true,
      data: {
        user: users[0],
        orders,
        addresses,
      },
    });
  } catch (err) {
    next(err);
  }
};

const toggleUserStatus = async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    if (userId === req.user.id) {
      throw new ApiError(400, 'You cannot deactivate your own admin account.');
    }

    const [rows] = await pool.query('SELECT id, role, is_active FROM users WHERE id = ?', [userId]);
    if (rows.length === 0) {
      throw new ApiError(404, 'User not found.');
    }

    const nextActive = req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : rows[0].is_active ? 0 : 1;
    await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [nextActive, userId]);

    res.json({
      success: true,
      message: `Account ${nextActive ? 'activated' : 'deactivated'} successfully.`,
      data: { id: userId, isActive: Boolean(nextActive) },
    });
  } catch (err) {
    next(err);
  }
};

const getAllOrders = async (req, res, next) => {
  try {
    const status = req.query.status;
    const search = String(req.query.search || '').trim();
    const conditions = [];
    const params = [];

    if (status && status !== 'ALL') {
      conditions.push('o.order_status = ?');
      params.push(status);
    }

    if (search) {
      const term = `%${search}%`;
      conditions.push('(o.order_number LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)');
      params.push(term, term, term);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [orders] = await pool.query(
      `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT p.razorpay_payment_id FROM payments p WHERE p.order_id = o.id ORDER BY p.created_at DESC LIMIT 1) AS razorpay_payment_id
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ${whereSql}
       ORDER BY o.created_at DESC`,
      params
    );

    res.json({ success: true, data: orders });
  } catch (err) {
    next(err);
  }
};

const VALID_ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

const updateOrderStatus = async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    const { orderStatus, reason = 'Cancelled by admin' } = req.body;

    if (!VALID_ORDER_STATUSES.includes(orderStatus)) {
      throw new ApiError(400, 'Invalid order status.');
    }

    if (orderStatus === 'Cancelled') {
      const cancelled = await cancelOrderWithTransaction({
        orderId,
        userId: req.user.id,
        isAdmin: true,
        reason,
      });
      notifyOrderStatusChange({ orderId, newStatus: 'Cancelled' });
      return res.json({
        success: true,
        message: 'Order cancelled and stock restored.',
        data: cancelled,
      });
    }

    const [orders] = await pool.query('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
    if (orders.length === 0) {
      throw new ApiError(404, 'Order not found.');
    }

    const order = orders[0];
    if (order.order_status === 'Cancelled') {
      throw new ApiError(400, 'Cancelled orders cannot be transitioned to another status.');
    }

    // Whenever an order is marked Delivered, ensure payment_status is PAID
    let nextPaymentStatus = order.payment_status;
    if (orderStatus === 'Delivered' && order.payment_status !== 'PAID') {
      nextPaymentStatus = 'PAID';
      const nextGatewayStatus = order.payment_method === 'COD' ? 'COD_COLLECTED' : 'CAPTURED';
      await pool.query(
        'UPDATE payments SET status = ?, paid_at = COALESCE(paid_at, NOW()) WHERE order_id = ?',
        [nextGatewayStatus, orderId]
      );
    }

    await pool.query('UPDATE orders SET order_status = ?, payment_status = ? WHERE id = ?', [
      orderStatus,
      nextPaymentStatus,
      orderId,
    ]);

    notifyOrderStatusChange({ orderId, newStatus: orderStatus });

    res.json({
      success: true,
      message: `Order status updated to "${orderStatus}".`,
      data: { orderId, orderStatus, paymentStatus: nextPaymentStatus },
    });
  } catch (err) {
    next(err);
  }
};

const getInventory = async (req, res, next) => {
  try {
    const filter = req.query.filter; // all | low | out
    let whereSql = '';
    if (filter === 'low') {
      whereSql = 'WHERE p.stock_quantity > 0 AND p.stock_quantity <= p.low_stock_threshold';
    } else if (filter === 'out') {
      whereSql = 'WHERE p.stock_quantity = 0';
    }

    const [products] = await pool.query(
      `SELECT p.id, p.name, p.sku, p.brand, p.price, p.stock_quantity, p.low_stock_threshold,
              p.is_active, p.sales_count, c.name AS category_name,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereSql}
       ORDER BY p.stock_quantity ASC, p.name ASC`
    );

    const [transactions] = await pool.query(
      `SELECT it.*, p.name AS product_name, p.sku, u.full_name AS actor_name
       FROM inventory_transactions it
       JOIN products p ON p.id = it.product_id
       LEFT JOIN users u ON u.id = it.created_by
       ORDER BY it.created_at DESC
       LIMIT 30`
    );

    res.json({
      success: true,
      data: {
        products,
        recentTransactions: transactions,
      },
    });
  } catch (err) {
    next(err);
  }
};

const updateInventoryStock = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const productId = Number(req.params.productId);
    const { stockQuantity, note = 'Manual admin stock update' } = req.body;
    const nextStock = Number(stockQuantity);

    if (!Number.isInteger(nextStock) || nextStock < 0) {
      throw new ApiError(400, 'Stock quantity must be a non-negative integer.');
    }

    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT stock_quantity FROM products WHERE id = ? FOR UPDATE', [
      productId,
    ]);
    if (rows.length === 0) {
      throw new ApiError(404, 'Product not found.');
    }

    const delta = nextStock - Number(rows[0].stock_quantity);
    if (delta !== 0) {
      await adjustStockWithConn(conn, {
        productId,
        changeType: delta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
        quantityDelta: delta,
        note,
        userId: req.user.id,
      });
    }

    await conn.commit();
    res.json({
      success: true,
      message: 'Inventory updated successfully.',
      data: { productId, stockQuantity: nextStock },
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    next(err);
  } finally {
    conn.release();
  }
};

const getAllReviews = async (_req, res, next) => {
  try {
    const [reviews] = await pool.query(
      `SELECT r.*, p.name AS product_name, p.sku, u.full_name AS author_name, u.email AS author_email
       FROM reviews r
       JOIN products p ON p.id = r.product_id
       JOIN users u ON u.id = r.user_id
       ORDER BY r.created_at DESC`
    );
    res.json({ success: true, data: reviews });
  } catch (err) {
    next(err);
  }
};

const moderateReview = async (req, res, next) => {
  try {
    const reviewId = Number(req.params.id);
    const { isApproved } = req.body;

    const [rows] = await pool.query('SELECT product_id FROM reviews WHERE id = ?', [reviewId]);
    if (rows.length === 0) {
      throw new ApiError(404, 'Review not found.');
    }

    await pool.query('UPDATE reviews SET is_approved = ? WHERE id = ?', [
      isApproved ? 1 : 0,
      reviewId,
    ]);
    await recalculateProductRating(rows[0].product_id);

    res.json({
      success: true,
      message: `Review ${isApproved ? 'approved' : 'hidden'}.`,
    });
  } catch (err) {
    next(err);
  }
};

const getReports = async (_req, res, next) => {
  try {
    const [categorySales] = await pool.query(
      `SELECT c.name AS category_name,
              COUNT(DISTINCT oi.order_id) AS orders_count,
              COALESCE(SUM(oi.quantity), 0) AS units_sold,
              COALESCE(SUM(oi.line_total), 0) AS revenue
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.order_status != 'Cancelled'
       GROUP BY c.id
       ORDER BY revenue DESC`
    );

    const [statusBreakdown] = await pool.query(
      `SELECT order_status, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS total_amount
       FROM orders
       GROUP BY order_status`
    );

    res.json({
      success: true,
      data: {
        categorySales,
        statusBreakdown,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDashboard,
  getUsers,
  getUserDetails,
  toggleUserStatus,
  getAllOrders,
  updateOrderStatus,
  getInventory,
  updateInventoryStock,
  getAllReviews,
  moderateReview,
  getReports,
};
