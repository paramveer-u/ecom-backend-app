const express = require('express');
const { body } = require('express-validator');
const { handleChatMessage } = require('../controllers/chatController');
const { optionalAuthenticate } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validateMiddleware');

const router = express.Router();

router.post(
  '/',
  optionalAuthenticate,
  [
    body('message').trim().notEmpty().withMessage('Message cannot be empty.').isLength({ max: 500 }),
    validateRequest,
  ],
  handleChatMessage
);

module.exports = router;
