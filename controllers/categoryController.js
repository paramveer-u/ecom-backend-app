const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

const slugify = (text) =>
  text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const getCategories = async (req, res, next) => {
  try {
    const includeInactive = req.query.includeInactive === 'true' && req.user?.role === 'ADMIN';
    const whereClause = includeInactive ? '' : 'WHERE c.is_active = 1';

    const [rows] = await pool.query(
      `SELECT c.id, c.name, c.slug, c.description, c.image_url, c.is_active, c.created_at, c.updated_at,
              COUNT(p.id) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.is_active = 1
       ${whereClause}
       GROUP BY c.id
       ORDER BY c.name ASC`
    );

    res.json({
      success: true,
      data: rows,
    });
  } catch (err) {
    next(err);
  }
};

const createCategory = async (req, res, next) => {
  try {
    const { name, description = '', imageUrl = '', isActive = true } = req.body;
    const slug = slugify(name);

    const [existing] = await pool.query(
      'SELECT id FROM categories WHERE name = ? OR slug = ? LIMIT 1',
      [name.trim(), slug]
    );
    if (existing.length > 0) {
      throw new ApiError(409, 'A category with this name already exists.');
    }

    const [result] = await pool.query(
      'INSERT INTO categories (name, slug, description, image_url, is_active) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), slug, description.trim(), imageUrl.trim() || null, isActive ? 1 : 0]
    );

    const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [result.insertId]);
    res.status(201).json({
      success: true,
      message: 'Category created successfully.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
};

const updateCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description, imageUrl, isActive } = req.body;

    const [existing] = await pool.query('SELECT * FROM categories WHERE id = ?', [id]);
    if (existing.length === 0) {
      throw new ApiError(404, 'Category not found.');
    }

    const updatedName = name ? name.trim() : existing[0].name;
    const updatedSlug = slugify(updatedName);

    const [dup] = await pool.query(
      'SELECT id FROM categories WHERE (name = ? OR slug = ?) AND id != ? LIMIT 1',
      [updatedName, updatedSlug, id]
    );
    if (dup.length > 0) {
      throw new ApiError(409, 'Another category with this name already exists.');
    }

    await pool.query(
      `UPDATE categories
       SET name = ?, slug = ?, description = ?, image_url = ?, is_active = ?
       WHERE id = ?`,
      [
        updatedName,
        updatedSlug,
        description !== undefined ? description.trim() : existing[0].description,
        imageUrl !== undefined ? imageUrl.trim() || null : existing[0].image_url,
        isActive !== undefined ? (isActive ? 1 : 0) : existing[0].is_active,
        id,
      ]
    );

    const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Category updated successfully.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
};

const deleteCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const reassignTo = req.query.reassignTo ? Number(req.query.reassignTo) : null;

    const [existing] = await pool.query('SELECT * FROM categories WHERE id = ?', [id]);
    if (existing.length === 0) {
      throw new ApiError(404, 'Category not found.');
    }

    const [prodCountRows] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM products WHERE category_id = ?',
      [id]
    );
    const productCount = prodCountRows[0].cnt;

    if (productCount > 0) {
      if (!reassignTo || reassignTo === Number(id)) {
        throw new ApiError(
          409,
          `Cannot delete category containing ${productCount} product(s). Reassign products to another category first.`
        );
      }

      const [targetCat] = await pool.query('SELECT id FROM categories WHERE id = ?', [reassignTo]);
      if (targetCat.length === 0) {
        throw new ApiError(404, 'Target reassignment category not found.');
      }

      await pool.query('UPDATE products SET category_id = ? WHERE category_id = ?', [
        reassignTo,
        id,
      ]);
    }

    await pool.query('DELETE FROM categories WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Category deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};
