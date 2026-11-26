const express = require('express');
const { body, param } = require('express-validator');
const {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
} = require('../controllers/addressController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', getAddresses);

router.post(
  '/',
  [
    body('fullName').trim().isLength({ min: 2, max: 120 }).withMessage('Recipient name is required.'),
    body('phone').trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required.'),
    body('addressLine1').trim().isLength({ min: 4, max: 255 }).withMessage('Street address is required.'),
    body('city').trim().isLength({ min: 2, max: 100 }).withMessage('City is required.'),
    body('state').trim().isLength({ min: 2, max: 100 }).withMessage('State is required.'),
    body('postalCode').trim().isLength({ min: 4, max: 20 }).withMessage('Postal code is required.'),
    body('addressType').optional().isIn(['HOME', 'WORK', 'OTHER']).withMessage('Invalid address type.'),
    validateRequest,
  ],
  createAddress
);

router.put(
  '/:id',
  [param('id').isInt({ min: 1 }).withMessage('Invalid address ID.'), validateRequest],
  updateAddress
);

router.delete(
  '/:id',
  [param('id').isInt({ min: 1 }).withMessage('Invalid address ID.'), validateRequest],
  deleteAddress
);

module.exports = router;
