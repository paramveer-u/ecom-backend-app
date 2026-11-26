const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');
const { FREE_DELIVERY_THRESHOLD, STANDARD_DELIVERY_FEE } = require('../services/orderService');

const getOrCreateCartId = async (conn, userId) => {
  const [rows] = await conn.query('SELECT id FROM carts WHERE user_id = ? LIMIT 1', [userId]);
  if (rows.length > 0) return rows[0].id;

  const [res] = await conn.query('INSERT INTO carts (user_id) VALUES (?)', [userId]);
  return res.insertId;
};

const fetchCartSummary = async (userId) => {
  const [items] = await pool.query(
    `SELECT ci.id AS item_id, ci.quantity, p.id AS product_id, p.name, p.slug, p.brand, p.sku,
            p.price, p.original_price, p.discount_percent, p.stock_quantity, p.is_active,
            c.name AS category_name,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
     FROM carts ct
     JOIN cart_items ci ON ci.cart_id = ct.id
     JOIN products p ON p.id = ci.product_id
     JOIN categories c ON c.id = p.category_id
     WHERE ct.user_id = ?
     ORDER BY ci.created_at DESC`,
    [userId]
  );

  let subtotal = 0;
  let originalSubtotal = 0;
  let totalItems = 0;

  const formattedItems = items.map((item) => {
    const lineTotal = Number((Number(item.price) * item.quantity).toFixed(2));
    const lineOriginal = Number((Number(item.original_price) * item.quantity).toFixed(2));
    subtotal += lineTotal;
    originalSubtotal += lineOriginal;
    totalItems += Number(item.quantity);
    return {
      ...item,
      line_total: lineTotal,
      in_stock: item.stock_quantity >= item.quantity && Boolean(item.is_active),
    };
  });

  subtotal = Number(subtotal.toFixed(2));
  originalSubtotal = Number(originalSubtotal.toFixed(2));
  const discountSavings = Number(Math.max(0, originalSubtotal - subtotal).toFixed(2));
  const deliveryFee =
    formattedItems.length === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
  const totalAmount = Number((subtotal + deliveryFee).toFixed(2));

  return {
    items: formattedItems,
    summary: {
      totalItems,
      subtotal,
      originalSubtotal,
      discountSavings,
      deliveryFee,
      freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
      totalAmount,
    },
  };
};

const getCart = async (req, res, next) => {
  try {
    const cart = await fetchCartSummary(req.user.id);
    res.json({ success: true, data: cart });
  } catch (err) {
    next(err);
  }
};

const addToCart = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const productId = Number(req.body.productId);
    const quantity = Number(req.body.quantity || 1);

    const [prodRows] = await conn.query(
      'SELECT id, name, stock_quantity, is_active FROM products WHERE id = ? LIMIT 1',
      [productId]
    );
    if (prodRows.length === 0 || !prodRows[0].is_active) {
      throw new ApiError(404, 'Product not found or currently unavailable.');
    }

    const product = prodRows[0];
    if (product.stock_quantity < 1) {
      throw new ApiError(400, `"${product.name}" is currently out of stock.`);
    }

    const cartId = await getOrCreateCartId(conn, req.user.id);
    const [existing] = await conn.query(
      'SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ? LIMIT 1',
      [cartId, productId]
    );

    const newQty = existing.length > 0 ? existing[0].quantity + quantity : quantity;
    if (newQty > product.stock_quantity) {
      throw new ApiError(
        400,
        `Cannot add ${quantity} more. Only ${product.stock_quantity} unit(s) of "${product.name}" available in stock.`
      );
    }

    if (existing.length > 0) {
      await conn.query('UPDATE cart_items SET quantity = ? WHERE id = ?', [newQty, existing[0].id]);
    } else {
      await conn.query('INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)', [
        cartId,
        productId,
        newQty,
      ]);
    }

    const cart = await fetchCartSummary(req.user.id);
    res.status(201).json({
      success: true,
      message: 'Product added to cart.',
      data: cart,
    });
  } catch (err) {
    next(err);
  } finally {
    conn.release();
  }
};

const updateCartItem = async (req, res, next) => {
  try {
    const itemId = Number(req.params.itemId);
    const quantity = Number(req.body.quantity);

    const [rows] = await pool.query(
      `SELECT ci.id, ci.product_id, p.name, p.stock_quantity, p.is_active
       FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       JOIN products p ON p.id = ci.product_id
       WHERE ci.id = ? AND c.user_id = ?
       LIMIT 1`,
      [itemId, req.user.id]
    );

    if (rows.length === 0) {
      throw new ApiError(404, 'Cart item not found.');
    }

    const item = rows[0];
    if (quantity <= 0) {
      await pool.query('DELETE FROM cart_items WHERE id = ?', [itemId]);
    } else {
      if (!item.is_active) {
        throw new ApiError(400, `"${item.name}" is currently unavailable.`);
      }
      if (quantity > item.stock_quantity) {
        throw new ApiError(
          400,
          `Only ${item.stock_quantity} unit(s) of "${item.name}" available in stock.`
        );
      }
      await pool.query('UPDATE cart_items SET quantity = ? WHERE id = ?', [quantity, itemId]);
    }

    const cart = await fetchCartSummary(req.user.id);
    res.json({
      success: true,
      message: 'Cart updated.',
      data: cart,
    });
  } catch (err) {
    next(err);
  }
};

const removeCartItem = async (req, res, next) => {
  try {
    const itemId = Number(req.params.itemId);
    const [result] = await pool.query(
      `DELETE ci FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       WHERE ci.id = ? AND c.user_id = ?`,
      [itemId, req.user.id]
    );

    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Cart item not found.');
    }

    const cart = await fetchCartSummary(req.user.id);
    res.json({
      success: true,
      message: 'Item removed from cart.',
      data: cart,
    });
  } catch (err) {
    next(err);
  }
};

const clearCart = async (req, res, next) => {
  try {
    await pool.query(
      `DELETE ci FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       WHERE c.user_id = ?`,
      [req.user.id]
    );
    const cart = await fetchCartSummary(req.user.id);
    res.json({
      success: true,
      message: 'Cart cleared.',
      data: cart,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
};
