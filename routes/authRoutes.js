const express = require('express');
const { body } = require('express-validator');
const { register, login, logout, getMe, updateProfile } = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.post(
  '/register',
  [
    body('fullName').trim().isLength({ min: 2, max: 120 }).withMessage('Full name must be 2–120 characters.'),
    body('email').trim().isEmail().withMessage('Valid email address is required.'),
    body('password')
      .isLength({ min: 6, max: 100 })
      .withMessage('Password must be at least 6 characters long.'),
    body('confirmPassword')
      .custom((val, { req }) => val === req.body.password)
      .withMessage('Passwords do not match.'),
    validateRequest,
  ],
  register
);

router.post(
  '/login',
  [
    body('email').trim().isEmail().withMessage('Valid email is required.'),
    body('password').notEmpty().withMessage('Password is required.'),
    validateRequest,
  ],
  login
);

router.post('/logout', logout);
router.get('/me', authenticate, getMe);
router.put(
  '/profile',
  authenticate,
  [
    body('fullName').trim().isLength({ min: 2, max: 120 }).withMessage('Full name must be 2–120 characters.'),
    validateRequest,
  ],
  updateProfile
);

module.exports = router;
