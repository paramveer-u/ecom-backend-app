const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

/**
 * Extracts JWT from HTTP-only cookie or Authorization Bearer header,
 * verifies signature, and attaches sanitized user to req.user.
 */
const authenticate = async (req, res, next) => {
  try {
    let token = req.cookies?.em_token;

    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      throw new ApiError(401, 'Authentication required. Please log in.');
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ? LIMIT 1',
      [decoded.id]
    );

    if (rows.length === 0) {
      throw new ApiError(401, 'User account no longer exists.');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new ApiError(403, 'Your account has been deactivated. Contact support.');
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(new ApiError(401, 'Invalid or expired session. Please log in again.'));
    }
    return next(err);
  }
};

/**
 * Optional auth middleware for public routes that personalize results when signed in.
 */
const optionalAuthenticate = async (req, res, next) => {
  try {
    let token = req.cookies?.em_token;
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }
    if (!token) return next();

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, role, is_active FROM users WHERE id = ? AND is_active = 1 LIMIT 1',
      [decoded.id]
    );
    if (rows.length > 0) {
      req.user = rows[0];
    }
  } catch {
    // Ignore invalid optional tokens
  }
  return next();
};

module.exports = {
  authenticate,
  optionalAuthenticate,
};
