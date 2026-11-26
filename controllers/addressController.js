const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

const getAddresses = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC',
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

const createAddress = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const {
      fullName,
      phone,
      addressLine1,
      addressLine2 = '',
      city,
      state,
      postalCode,
      country = 'India',
      addressType = 'HOME',
      isDefault = false,
    } = req.body;

    await conn.beginTransaction();

    const [existing] = await conn.query('SELECT COUNT(*) AS cnt FROM addresses WHERE user_id = ?', [
      req.user.id,
    ]);
    const shouldBeDefault = isDefault || existing[0].cnt === 0;

    if (shouldBeDefault) {
      await conn.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
    }

    const [result] = await conn.query(
      `INSERT INTO addresses
       (user_id, full_name, phone, address_line1, address_line2, city, state, postal_code, country, address_type, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        fullName.trim(),
        phone.trim(),
        addressLine1.trim(),
        addressLine2.trim() || null,
        city.trim(),
        state.trim(),
        postalCode.trim(),
        country.trim(),
        addressType,
        shouldBeDefault ? 1 : 0,
      ]
    );

    await conn.commit();

    const [rows] = await pool.query('SELECT * FROM addresses WHERE id = ?', [result.insertId]);
    res.status(201).json({
      success: true,
      message: 'Address added successfully.',
      data: rows[0],
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    next(err);
  } finally {
    conn.release();
  }
};

const updateAddress = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const addressId = Number(req.params.id);
    const [existingRows] = await conn.query(
      'SELECT * FROM addresses WHERE id = ? AND user_id = ? LIMIT 1',
      [addressId, req.user.id]
    );
    if (existingRows.length === 0) {
      throw new ApiError(404, 'Address not found.');
    }
    const existing = existingRows[0];

    const {
      fullName,
      phone,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      country,
      addressType,
      isDefault,
    } = req.body;

    await conn.beginTransaction();

    if (isDefault) {
      await conn.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
    }

    await conn.query(
      `UPDATE addresses SET
        full_name = ?, phone = ?, address_line1 = ?, address_line2 = ?,
        city = ?, state = ?, postal_code = ?, country = ?, address_type = ?, is_default = ?
       WHERE id = ? AND user_id = ?`,
      [
        fullName !== undefined ? fullName.trim() : existing.full_name,
        phone !== undefined ? phone.trim() : existing.phone,
        addressLine1 !== undefined ? addressLine1.trim() : existing.address_line1,
        addressLine2 !== undefined ? addressLine2.trim() || null : existing.address_line2,
        city !== undefined ? city.trim() : existing.city,
        state !== undefined ? state.trim() : existing.state,
        postalCode !== undefined ? postalCode.trim() : existing.postal_code,
        country !== undefined ? country.trim() : existing.country,
        addressType !== undefined ? addressType : existing.address_type,
        isDefault !== undefined ? (isDefault ? 1 : 0) : existing.is_default,
        addressId,
        req.user.id,
      ]
    );

    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM addresses WHERE id = ?', [addressId]);
    res.json({
      success: true,
      message: 'Address updated successfully.',
      data: rows[0],
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    next(err);
  } finally {
    conn.release();
  }
};

const deleteAddress = async (req, res, next) => {
  try {
    const addressId = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM addresses WHERE id = ? AND user_id = ?', [
      addressId,
      req.user.id,
    ]);
    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Address not found.');
    }
    res.json({ success: true, message: 'Address deleted.' });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
};
