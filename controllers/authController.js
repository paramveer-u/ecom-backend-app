const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');
const { generateToken, getCookieOptions } = require('../utils/generateToken');

const sanitizeUser = (user) => ({
  id: user.id,
  fullName: user.full_name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  isActive: Boolean(user.is_active),
  createdAt: user.created_at,
});

const register = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { fullName, email, password, phone = null, address = null } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const [existing] = await conn.query('SELECT id FROM users WHERE email = ? LIMIT 1', [
      normalizedEmail,
    ]);
    if (existing.length > 0) {
      throw new ApiError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, 'CUSTOMER', 1)`,
      [fullName.trim(), normalizedEmail, passwordHash, phone ? phone.trim() : null]
    );

    const userId = result.insertId;

    // Optional initial address during registration
    if (address && address.addressLine1 && address.city && address.state && address.postalCode) {
      await conn.query(
        `INSERT INTO addresses
         (user_id, full_name, phone, address_line1, address_line2, city, state, postal_code, country, address_type, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          userId,
          address.fullName || fullName.trim(),
          address.phone || phone || '0000000000',
          address.addressLine1.trim(),
          address.addressLine2 ? address.addressLine2.trim() : null,
          address.city.trim(),
          address.state.trim(),
          address.postalCode.trim(),
          address.country || 'India',
          address.addressType || 'HOME',
        ]
      );
    }

    await conn.commit();

    const [rows] = await conn.query(
      'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ?',
      [userId]
    );

    const user = rows[0];
    const token = generateToken(user);

    res.cookie('em_token', token, getCookieOptions());
    res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      data: {
        user: sanitizeUser(user),
      },
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    next(err);
  } finally {
    conn.release();
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const [rows] = await pool.query(
      'SELECT id, full_name, email, password_hash, phone, role, is_active, created_at FROM users WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );

    if (rows.length === 0) {
      throw new ApiError(401, 'Invalid email or password.');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new ApiError(403, 'Your account has been deactivated. Contact ElectroMart support.');
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw new ApiError(401, 'Invalid email or password.');
    }

    const token = generateToken(user);
    res.cookie('em_token', token, getCookieOptions());

    res.json({
      success: true,
      message: 'Logged in successfully.',
      data: {
        user: sanitizeUser(user),
      },
    });
  } catch (err) {
    next(err);
  }
};

const logout = async (_req, res) => {
  res.clearCookie('em_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  });
  res.json({
    success: true,
    message: 'Logged out successfully.',
  });
};

const getMe = async (req, res) => {
  res.json({
    success: true,
    data: {
      user: sanitizeUser(req.user),
    },
  });
};

const updateProfile = async (req, res, next) => {
  try {
    const { fullName, phone } = req.body;
    await pool.query('UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [
      fullName.trim(),
      phone ? phone.trim() : null,
      req.user.id,
    ]);

    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    res.json({
      success: true,
      message: 'Profile updated successfully.',
      data: { user: sanitizeUser(rows[0]) },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  register,
  login,
  logout,
  getMe,
  updateProfile,
};
