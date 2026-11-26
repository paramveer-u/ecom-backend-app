const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

const recalculateProductRating = async (productId) => {
  const [agg] = await pool.query(
    `SELECT COALESCE(ROUND(AVG(rating), 2), 0) AS avg_rating, COUNT(*) AS total_count
     FROM reviews
     WHERE product_id = ? AND is_approved = 1`,
    [productId]
  );

  await pool.query('UPDATE products SET rating_avg = ?, rating_count = ? WHERE id = ?', [
    agg[0].avg_rating,
    agg[0].total_count,
    productId,
  ]);
};

const getProductReviews = async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    const [reviews] = await pool.query(
      `SELECT r.id, r.product_id, r.user_id, r.rating, r.title, r.comment, r.is_approved, r.created_at, r.updated_at,
              u.full_name AS author_name
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.product_id = ? AND r.is_approved = 1
       ORDER BY r.created_at DESC`,
      [productId]
    );

    res.json({ success: true, data: reviews });
  } catch (err) {
    next(err);
  }
};

const createReview = async (req, res, next) => {
  try {
    const { productId, rating, title = '', comment } = req.body;
    const pid = Number(productId);

    const [prod] = await pool.query('SELECT id FROM products WHERE id = ? AND is_active = 1', [pid]);
    if (prod.length === 0) {
      throw new ApiError(404, 'Product not found.');
    }

    const [existing] = await pool.query(
      'SELECT id FROM reviews WHERE product_id = ? AND user_id = ? LIMIT 1',
      [pid, req.user.id]
    );
    if (existing.length > 0) {
      throw new ApiError(409, 'You have already reviewed this product. You can edit your review.');
    }

    const [resInsert] = await pool.query(
      'INSERT INTO reviews (product_id, user_id, rating, title, comment, is_approved) VALUES (?, ?, ?, ?, ?, 1)',
      [pid, req.user.id, Number(rating), title.trim() || null, comment.trim()]
    );

    await recalculateProductRating(pid);

    const [rows] = await pool.query(
      `SELECT r.*, u.full_name AS author_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.id = ?`,
      [resInsert.insertId]
    );

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
};

const updateReview = async (req, res, next) => {
  try {
    const reviewId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM reviews WHERE id = ? LIMIT 1', [reviewId]);
    if (rows.length === 0) {
      throw new ApiError(404, 'Review not found.');
    }

    const review = rows[0];
    if (review.user_id !== req.user.id && req.user.role !== 'ADMIN') {
      throw new ApiError(403, 'You cannot edit this review.');
    }

    const { rating, title, comment } = req.body;
    await pool.query(
      'UPDATE reviews SET rating = ?, title = ?, comment = ? WHERE id = ?',
      [
        rating !== undefined ? Number(rating) : review.rating,
        title !== undefined ? title.trim() || null : review.title,
        comment !== undefined ? comment.trim() : review.comment,
        reviewId,
      ]
    );

    await recalculateProductRating(review.product_id);

    const [updated] = await pool.query(
      'SELECT r.*, u.full_name AS author_name FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.id = ?',
      [reviewId]
    );

    res.json({
      success: true,
      message: 'Review updated.',
      data: updated[0],
    });
  } catch (err) {
    next(err);
  }
};

const deleteReview = async (req, res, next) => {
  try {
    const reviewId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM reviews WHERE id = ? LIMIT 1', [reviewId]);
    if (rows.length === 0) {
      throw new ApiError(404, 'Review not found.');
    }

    const review = rows[0];
    if (review.user_id !== req.user.id && req.user.role !== 'ADMIN') {
      throw new ApiError(403, 'You are not authorized to delete this review.');
    }

    await pool.query('DELETE FROM reviews WHERE id = ?', [reviewId]);
    await recalculateProductRating(review.product_id);

    res.json({
      success: true,
      message: 'Review deleted.',
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  recalculateProductRating,
  getProductReviews,
  createReview,
  updateReview,
  deleteReview,
};
