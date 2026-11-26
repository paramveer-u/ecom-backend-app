const express = require('express');
const { body, param } = require('express-validator');
const {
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
} = require('../controllers/adminController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/adminMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate, requireAdmin);

router.get('/dashboard', getDashboard);
router.get('/users', getUsers);
router.get('/users/:id', [param('id').isInt({ min: 1 }), validateRequest], getUserDetails);
router.put('/users/:id/status', [param('id').isInt({ min: 1 }), validateRequest], toggleUserStatus);

router.get('/orders', getAllOrders);
router.put(
  '/orders/:id/status',
  [
    param('id').isInt({ min: 1 }).withMessage('Invalid order ID.'),
    body('orderStatus').notEmpty().withMessage('orderStatus is required.'),
    validateRequest,
  ],
  updateOrderStatus
);

router.get('/inventory', getInventory);
router.put(
  '/inventory/:productId',
  [
    param('productId').isInt({ min: 1 }).withMessage('Invalid product ID.'),
    body('stockQuantity').isInt({ min: 0 }).withMessage('stockQuantity must be >= 0.'),
    validateRequest,
  ],
  updateInventoryStock
);

router.get('/reviews', getAllReviews);
router.put(
  '/reviews/:id/moderate',
  [
    param('id').isInt({ min: 1 }).withMessage('Invalid review ID.'),
    body('isApproved').isBoolean().withMessage('isApproved boolean is required.'),
    validateRequest,
  ],
  moderateReview
);

router.get('/reports', getReports);

module.exports = router;
