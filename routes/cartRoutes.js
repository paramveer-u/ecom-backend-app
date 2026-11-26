const express = require('express');
const { body, param } = require('express-validator');
const {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
} = require('../controllers/cartController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', getCart);

router.post(
  '/',
  [
    body('productId').isInt({ min: 1 }).withMessage('Valid productId is required.'),
    body('quantity').optional().isInt({ min: 1, max: 99 }).withMessage('Quantity must be between 1 and 99.'),
    validateRequest,
  ],
  addToCart
);

router.put(
  '/:itemId',
  [
    param('itemId').isInt({ min: 1 }).withMessage('Invalid cart item ID.'),
    body('quantity').isInt({ min: 0, max: 99 }).withMessage('Quantity must be 0–99.'),
    validateRequest,
  ],
  updateCartItem
);

router.delete('/clear', clearCart);

router.delete(
  '/:itemId',
  [param('itemId').isInt({ min: 1 }).withMessage('Invalid cart item ID.'), validateRequest],
  removeCartItem
);

module.exports = router;
