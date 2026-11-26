const express = require('express');
const { body, param } = require('express-validator');
const {
  getProducts,
  getSearchSuggestions,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} = require('../controllers/productController');
const { authenticate, optionalAuthenticate } = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/adminMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');
const { uploadProductImages } = require('../middleware/uploadMiddleware');

const router = express.Router();

router.get('/', optionalAuthenticate, getProducts);
router.get('/suggestions', getSearchSuggestions);
router.get('/:id', optionalAuthenticate, getProductById);

router.post(
  '/',
  authenticate,
  requireAdmin,
  uploadProductImages.array('images', 8),
  [
    body('name').trim().isLength({ min: 2, max: 200 }).withMessage('Product name is required.'),
    body('brand').trim().isLength({ min: 1, max: 100 }).withMessage('Brand is required.'),
    body('categoryId').isInt({ min: 1 }).withMessage('Valid category is required.'),
    body('sku').trim().isLength({ min: 2, max: 80 }).withMessage('SKU is required.'),
    body('description').trim().isLength({ min: 10 }).withMessage('Description must be at least 10 characters.'),
    body('price').isFloat({ min: 0 }).withMessage('Valid price is required.'),
    body('originalPrice').optional().isFloat({ min: 0 }).withMessage('Valid original price is required.'),
    body('stockQuantity').isInt({ min: 0 }).withMessage('Stock quantity must be 0 or more.'),
    validateRequest,
  ],
  createProduct
);

router.put(
  '/:id',
  authenticate,
  requireAdmin,
  uploadProductImages.array('images', 8),
  [param('id').isInt({ min: 1 }).withMessage('Invalid product ID.'), validateRequest],
  updateProduct
);

router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  [param('id').isInt({ min: 1 }).withMessage('Invalid product ID.'), validateRequest],
  deleteProduct
);

module.exports = router;
