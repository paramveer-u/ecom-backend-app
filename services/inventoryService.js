const ApiError = require('../utils/ApiError');

/**
 * Adjusts a product's stock atomically within an active DB transaction
 * and logs an entry in inventory_transactions.
 */
const adjustStockWithConn = async (
  conn,
  { productId, orderId = null, changeType, quantityDelta, note = null, userId = null }
) => {
  const [rows] = await conn.query(
    'SELECT id, name, stock_quantity FROM products WHERE id = ? FOR UPDATE',
    [productId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, `Product #${productId} not found.`);
  }

  const product = rows[0];
  const previousStock = Number(product.stock_quantity);
  const newStock = previousStock + Number(quantityDelta);

  if (newStock < 0) {
    throw new ApiError(
      400,
      `Insufficient stock for "${product.name}". Available: ${previousStock}, requested: ${Math.abs(
        quantityDelta
      )}.`
    );
  }

  await conn.query('UPDATE products SET stock_quantity = ? WHERE id = ?', [newStock, productId]);

  await conn.query(
    `INSERT INTO inventory_transactions
     (product_id, order_id, change_type, quantity_change, previous_stock, new_stock, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [productId, orderId, changeType, quantityDelta, previousStock, newStock, note, userId]
  );

  return { productId, previousStock, newStock };
};

/**
 * Deducts stock and increments sales_count for all items in an order.
 */
const deductStockForOrder = async (conn, orderId, items, userId = null) => {
  for (const item of items) {
    if (!item.product_id) continue;
    await adjustStockWithConn(conn, {
      productId: item.product_id,
      orderId,
      changeType: 'SALE',
      quantityDelta: -Number(item.quantity),
      note: `Order #${orderId} confirmed`,
      userId,
    });
    await conn.query('UPDATE products SET sales_count = sales_count + ? WHERE id = ?', [
      Number(item.quantity),
      item.product_id,
    ]);
  }
};

/**
 * Restores stock when an eligible order with deducted stock is cancelled.
 */
const restoreStockForOrder = async (conn, orderId, items, userId = null, reason = 'Order cancelled') => {
  const [existingRestores] = await conn.query(
    "SELECT id FROM inventory_transactions WHERE order_id = ? AND change_type = 'CANCEL_RETURN' LIMIT 1",
    [orderId]
  );
  if (existingRestores.length > 0) {
    return; // Already restored idempotently
  }

  const [saleTx] = await conn.query(
    "SELECT id FROM inventory_transactions WHERE order_id = ? AND change_type = 'SALE' LIMIT 1",
    [orderId]
  );
  if (saleTx.length === 0) {
    return; // Stock was never deducted (e.g., unpaid Razorpay order)
  }

  for (const item of items) {
    if (!item.product_id) continue;
    await adjustStockWithConn(conn, {
      productId: item.product_id,
      orderId,
      changeType: 'CANCEL_RETURN',
      quantityDelta: Number(item.quantity),
      note: reason,
      userId,
    });
    await conn.query(
      'UPDATE products SET sales_count = GREATEST(0, CAST(sales_count AS SIGNED) - ?) WHERE id = ?',
      [Number(item.quantity), item.product_id]
    );
  }
};

module.exports = {
  adjustStockWithConn,
  deductStockForOrder,
  restoreStockForOrder,
};
