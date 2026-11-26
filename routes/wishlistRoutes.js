const express = require('express');
const { body, param } = require('express-validator');
const {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
} = require('../controllers/wishlistController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', getWishlist);

router.post(
  '/',
  [body('productId').isInt({ min: 1 }).withMessage('Valid productId is required.'), validateRequest],
  addToWishlist
);

router.delete(
  '/:productId',
  [param('productId').isInt({ min: 1 }).withMessage('Invalid product ID.'), validateRequest],
  removeFromWishlist
);

module.exports = router;
