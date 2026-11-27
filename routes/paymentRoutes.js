const express = require('express');
const { body } = require('express-validator');
const {
  createPaymentOrder,
  verifyPayment,
  simulateTestPayment,
  recordPaymentFailure,
} = require('../controllers/paymentController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.post(
  '/create-order',
  authenticate,
  createPaymentOrder
);

router.post(
  '/verify',
  authenticate,
  [
    body('razorpay_order_id').trim().notEmpty().withMessage('razorpay_order_id is required.'),
    body('razorpay_payment_id').trim().notEmpty().withMessage('razorpay_payment_id is required.'),
    body('razorpay_signature').trim().notEmpty().withMessage('razorpay_signature is required.'),
    validateRequest,
  ],
  verifyPayment
);

router.post(
  '/simulate-success',
  authenticate,
  [
    body('razorpay_order_id').trim().notEmpty().withMessage('razorpay_order_id is required.'),
    validateRequest,
  ],
  simulateTestPayment
);

router.post('/failure', authenticate, recordPaymentFailure);

module.exports = router;
