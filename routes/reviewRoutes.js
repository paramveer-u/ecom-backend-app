const express = require('express');
const { body, param } = require('express-validator');
const {
  getProductReviews,
  createReview,
  updateReview,
  deleteReview,
} = require('../controllers/reviewController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.get(
  '/:productId',
  [param('productId').isInt({ min: 1 }).withMessage('Invalid product ID.'), validateRequest],
  getProductReviews
);

router.post(
  '/',
  authenticate,
  [
    body('productId').isInt({ min: 1 }).withMessage('Valid productId is required.'),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5.'),
    body('comment').trim().isLength({ min: 5, max: 2000 }).withMessage('Review comment must be at least 5 characters.'),
    validateRequest,
  ],
  createReview
);

router.put(
  '/:id',
  authenticate,
  [
    param('id').isInt({ min: 1 }).withMessage('Invalid review ID.'),
    body('rating').optional().isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5.'),
    body('comment').optional().trim().isLength({ min: 5, max: 2000 }).withMessage('Comment must be at least 5 characters.'),
    validateRequest,
  ],
  updateReview
);

router.delete(
  '/:id',
  authenticate,
  [param('id').isInt({ min: 1 }).withMessage('Invalid review ID.'), validateRequest],
  deleteReview
);

module.exports = router;
