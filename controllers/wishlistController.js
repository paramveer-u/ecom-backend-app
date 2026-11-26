const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

const getOrCreateWishlistId = async (userId) => {
  const [rows] = await pool.query('SELECT id FROM wishlists WHERE user_id = ? LIMIT 1', [userId]);
  if (rows.length > 0) return rows[0].id;
  const [res] = await pool.query('INSERT INTO wishlists (user_id) VALUES (?)', [userId]);
  return res.insertId;
};

const fetchWishlistItems = async (userId) => {
  const [rows] = await pool.query(
    `SELECT wi.id AS wishlist_item_id, wi.created_at AS added_at,
            p.id AS product_id, p.name, p.slug, p.brand, p.price, p.original_price,
            p.discount_percent, p.stock_quantity, p.rating_avg, p.rating_count, p.is_active,
            c.name AS category_name,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
     FROM wishlists w
     JOIN wishlist_items wi ON wi.wishlist_id = w.id
     JOIN products p ON p.id = wi.product_id
     JOIN categories c ON c.id = p.category_id
     WHERE w.user_id = ?
     ORDER BY wi.created_at DESC`,
    [userId]
  );
  return rows;
};

const getWishlist = async (req, res, next) => {
  try {
    const items = await fetchWishlistItems(req.user.id);
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
};

const addToWishlist = async (req, res, next) => {
  try {
    const productId = Number(req.body.productId);
    const [prod] = await pool.query('SELECT id FROM products WHERE id = ? AND is_active = 1 LIMIT 1', [
      productId,
    ]);
    if (prod.length === 0) {
      throw new ApiError(404, 'Product not found.');
    }

    const wishlistId = await getOrCreateWishlistId(req.user.id);
    await pool.query(
      'INSERT IGNORE INTO wishlist_items (wishlist_id, product_id) VALUES (?, ?)',
      [wishlistId, productId]
    );

    const items = await fetchWishlistItems(req.user.id);
    res.status(201).json({
      success: true,
      message: 'Added to wishlist.',
      data: items,
    });
  } catch (err) {
    next(err);
  }
};

const removeFromWishlist = async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    const [result] = await pool.query(
      `DELETE wi FROM wishlist_items wi
       JOIN wishlists w ON w.id = wi.wishlist_id
       WHERE w.user_id = ? AND wi.product_id = ?`,
      [req.user.id, productId]
    );

    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Product was not in your wishlist.');
    }

    const items = await fetchWishlistItems(req.user.id);
    res.json({
      success: true,
      message: 'Removed from wishlist.',
      data: items,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
};
