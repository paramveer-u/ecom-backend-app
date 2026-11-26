const express = require('express');
const { body, param } = require('express-validator');
const {
  createOrder,
  getMyOrders,
  getOrderById,
  cancelOrder,
} = require('../controllers/orderController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  [
    body('addressId').isInt({ min: 1 }).withMessage('Delivery address is required.'),
    body('paymentMethod').isIn(['RAZORPAY', 'COD']).withMessage('Payment method must be RAZORPAY or COD.'),
    validateRequest,
  ],
  createOrder
);

router.get('/my-orders', getMyOrders);

router.get(
  '/:id',
  [param('id').isInt({ min: 1 }).withMessage('Invalid order ID.'), validateRequest],
  getOrderById
);

router.put(
  '/:id/cancel',
  [param('id').isInt({ min: 1 }).withMessage('Invalid order ID.'), validateRequest],
  cancelOrder
);

module.exports = router;
