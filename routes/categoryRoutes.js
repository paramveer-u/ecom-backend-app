const express = require('express');
const { body, param } = require('express-validator');
const {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} = require('../controllers/categoryController');
const { authenticate, optionalAuthenticate } = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/adminMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.get('/', optionalAuthenticate, getCategories);

router.post(
  '/',
  authenticate,
  requireAdmin,
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Category name must be 2–100 characters.'),
    validateRequest,
  ],
  createCategory
);

router.put(
  '/:id',
  authenticate,
  requireAdmin,
  [
    param('id').isInt({ min: 1 }).withMessage('Invalid category ID.'),
    body('name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Category name must be 2–100 characters.'),
    validateRequest,
  ],
  updateCategory
);

router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  [param('id').isInt({ min: 1 }).withMessage('Invalid category ID.'), validateRequest],
  deleteCategory
);

module.exports = router;
