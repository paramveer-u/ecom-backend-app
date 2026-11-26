const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

const slugify = (text) =>
  text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const buildProductFilters = (query, isAdmin = false) => {
  const conditions = [];
  const params = [];

  if (!isAdmin || query.includeInactive !== 'true') {
    conditions.push('p.is_active = 1');
  }

  if (query.category) {
    if (/^\d+$/.test(String(query.category))) {
      conditions.push('p.category_id = ?');
      params.push(Number(query.category));
    } else {
      conditions.push('c.slug = ?');
      params.push(String(query.category).trim());
    }
  }

  if (query.brand) {
    const brands = String(query.brand)
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);
    if (brands.length > 0) {
      conditions.push(`p.brand IN (${brands.map(() => '?').join(',')})`);
      params.push(...brands);
    }
  }

  if (query.minPrice !== undefined && query.minPrice !== '') {
    conditions.push('p.price >= ?');
    params.push(Number(query.minPrice));
  }

  if (query.maxPrice !== undefined && query.maxPrice !== '') {
    conditions.push('p.price <= ?');
    params.push(Number(query.maxPrice));
  }

  if (query.minRating !== undefined && query.minRating !== '') {
    conditions.push('p.rating_avg >= ?');
    params.push(Number(query.minRating));
  }

  if (query.inStock === 'true') {
    conditions.push('p.stock_quantity > 0');
  } else if (query.inStock === 'false') {
    conditions.push('p.stock_quantity = 0');
  }

  if (query.featured === 'true') {
    conditions.push('p.is_featured = 1');
  }
  if (query.trending === 'true') {
    conditions.push('p.is_trending = 1');
  }
  if (query.bestSeller === 'true') {
    conditions.push('p.is_best_seller = 1');
  }
  if (query.onSale === 'true') {
    conditions.push('p.discount_percent > 0');
  }

  if (query.search) {
    const term = `%${String(query.search).trim()}%`;
    conditions.push(
      '(p.name LIKE ? OR p.brand LIKE ? OR p.description LIKE ? OR c.name LIKE ? OR p.sku LIKE ?)'
    );
    params.push(term, term, term, term, term);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereSql, params };
};

const getSortClause = (sort) => {
  switch (sort) {
    case 'price_asc':
      return 'p.price ASC, p.id DESC';
    case 'price_desc':
      return 'p.price DESC, p.id DESC';
    case 'rating':
      return 'p.rating_avg DESC, p.rating_count DESC, p.id DESC';
    case 'popularity':
      return 'p.sales_count DESC, p.rating_avg DESC, p.id DESC';
    case 'discount':
      return 'p.discount_percent DESC, p.id DESC';
    case 'newest':
    default:
      return 'p.created_at DESC, p.id DESC';
  }
};

const getProducts = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const offset = (page - 1) * limit;
    const isAdmin = req.user?.role === 'ADMIN';

    const { whereSql, params } = buildProductFilters(req.query, isAdmin);
    const orderBy = getSortClause(req.query.sort);

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereSql}`,
      params
    );
    const total = countRows[0].total;

    const [products] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const [brandRows] = await pool.query(
      'SELECT DISTINCT brand FROM products WHERE is_active = 1 ORDER BY brand ASC'
    );

    res.json({
      success: true,
      data: {
        products,
        brands: brandRows.map((b) => b.brand),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

const getSearchSuggestions = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.json({ success: true, data: [] });
    }
    const term = `%${q}%`;
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.slug, p.brand, p.price, c.name AS category_name,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_active = 1 AND (p.name LIKE ? OR p.brand LIKE ? OR c.name LIKE ?)
       ORDER BY p.sales_count DESC
       LIMIT 6`,
      [term, term, term]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

const getProductById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);
    const whereField = isNumeric ? 'p.id = ?' : 'p.slug = ?';

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE ${whereField}
       LIMIT 1`,
      [isNumeric ? Number(id) : id]
    );

    if (rows.length === 0) {
      throw new ApiError(404, 'Product not found.');
    }

    const product = rows[0];
    if (!product.is_active && req.user?.role !== 'ADMIN') {
      throw new ApiError(404, 'Product not found.');
    }

    const [images] = await pool.query(
      'SELECT id, image_url, alt_text, is_primary, sort_order FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC, id ASC',
      [product.id]
    );

    const [specifications] = await pool.query(
      'SELECT id, spec_key, spec_value, sort_order FROM product_specifications WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
      [product.id]
    );

    const [related] = await pool.query(
      `SELECT p.id, p.name, p.slug, p.brand, p.price, p.original_price, p.discount_percent,
              p.rating_avg, p.rating_count, p.stock_quantity, c.name AS category_name,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.category_id = ? AND p.id != ? AND p.is_active = 1
       ORDER BY p.sales_count DESC
       LIMIT 4`,
      [product.category_id, product.id]
    );

    res.json({
      success: true,
      data: {
        ...product,
        images,
        specifications,
        relatedProducts: related,
      },
    });
  } catch (err) {
    next(err);
  }
};

const parseJsonArray = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const createProduct = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const {
      name,
      brand,
      categoryId,
      sku,
      description,
      price,
      originalPrice,
      stockQuantity = 0,
      lowStockThreshold = 5,
      isFeatured = false,
      isTrending = false,
      isBestSeller = false,
      isActive = true,
      imageUrls,
      specifications,
    } = req.body;

    const numPrice = Number(price);
    const numOriginal = Number(originalPrice || price);
    if (numOriginal < numPrice) {
      throw new ApiError(400, 'Original price cannot be less than selling price.');
    }

    const discountPercent =
      numOriginal > numPrice
        ? Number((((numOriginal - numPrice) / numOriginal) * 100).toFixed(2))
        : 0;

    const baseSlug = slugify(name);
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    await conn.beginTransaction();

    const [catRows] = await conn.query('SELECT id FROM categories WHERE id = ?', [
      Number(categoryId),
    ]);
    if (catRows.length === 0) {
      throw new ApiError(404, 'Selected category does not exist.');
    }

    const [insertRes] = await conn.query(
      `INSERT INTO products (
        category_id, name, slug, brand, sku, description, price, original_price,
        discount_percent, stock_quantity, low_stock_threshold,
        is_featured, is_trending, is_best_seller, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(categoryId),
        name.trim(),
        uniqueSlug,
        brand.trim(),
        sku.trim().toUpperCase(),
        description.trim(),
        numPrice,
        numOriginal,
        discountPercent,
        Number(stockQuantity),
        Number(lowStockThreshold),
        isFeatured === true || isFeatured === 'true' ? 1 : 0,
        isTrending === true || isTrending === 'true' ? 1 : 0,
        isBestSeller === true || isBestSeller === 'true' ? 1 : 0,
        isActive === false || isActive === 'false' ? 0 : 1,
      ]
    );

    const productId = insertRes.insertId;

    // Combine uploaded files and URLs
    const uploadedPaths = (req.files || []).map((f) => `/uploads/${f.filename}`);
    const urlList = parseJsonArray(imageUrls).filter((u) => typeof u === 'string' && u.trim());
    const allImages = [...uploadedPaths, ...urlList];

    for (let i = 0; i < allImages.length; i++) {
      await conn.query(
        'INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order) VALUES (?, ?, ?, ?, ?)',
        [productId, allImages[i].trim(), `${name.trim()} image ${i + 1}`, i === 0 ? 1 : 0, i]
      );
    }

    const specList = parseJsonArray(specifications);
    for (let i = 0; i < specList.length; i++) {
      const s = specList[i];
      if (s?.specKey && s?.specValue) {
        await conn.query(
          'INSERT INTO product_specifications (product_id, spec_key, spec_value, sort_order) VALUES (?, ?, ?, ?)',
          [productId, String(s.specKey).trim(), String(s.specValue).trim(), i]
        );
      }
    }

    if (Number(stockQuantity) > 0) {
      await conn.query(
        `INSERT INTO inventory_transactions
         (product_id, change_type, quantity_change, previous_stock, new_stock, note, created_by)
         VALUES (?, 'INITIAL', ?, 0, ?, 'Initial product creation', ?)`,
        [productId, Number(stockQuantity), Number(stockQuantity), req.user.id]
      );
    }

    await conn.commit();

    const [created] = await pool.query('SELECT * FROM products WHERE id = ?', [productId]);
    res.status(201).json({
      success: true,
      message: 'Product created successfully.',
      data: created[0],
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    next(err);
  } finally {
    conn.release();
  }
};

const updateProduct = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { id } = req.params;
    await conn.beginTransaction();

    const [existingRows] = await conn.query('SELECT * FROM products WHERE id = ? FOR UPDATE', [id]);
    if (existingRows.length === 0) {
      throw new ApiError(404, 'Product not found.');
    }
    const existing = existingRows[0];

    const {
      name,
      brand,
      categoryId,
      sku,
      description,
      price,
      originalPrice,
      stockQuantity,
      lowStockThreshold,
      isFeatured,
      isTrending,
      isBestSeller,
      isActive,
      imageUrls,
      specifications,
    } = req.body;

    const nextPrice = price !== undefined ? Number(price) : Number(existing.price);
    const nextOriginal =
      originalPrice !== undefined ? Number(originalPrice) : Number(existing.original_price);

    if (nextOriginal < nextPrice) {
      throw new ApiError(400, 'Original price cannot be less than selling price.');
    }

    const discountPercent =
      nextOriginal > nextPrice
        ? Number((((nextOriginal - nextPrice) / nextOriginal) * 100).toFixed(2))
        : 0;

    const nextStock =
      stockQuantity !== undefined ? Number(stockQuantity) : Number(existing.stock_quantity);

    await conn.query(
      `UPDATE products SET
        category_id = ?,
        name = ?,
        brand = ?,
        sku = ?,
        description = ?,
        price = ?,
        original_price = ?,
        discount_percent = ?,
        stock_quantity = ?,
        low_stock_threshold = ?,
        is_featured = ?,
        is_trending = ?,
        is_best_seller = ?,
        is_active = ?
       WHERE id = ?`,
      [
        categoryId !== undefined ? Number(categoryId) : existing.category_id,
        name !== undefined ? name.trim() : existing.name,
        brand !== undefined ? brand.trim() : existing.brand,
        sku !== undefined ? sku.trim().toUpperCase() : existing.sku,
        description !== undefined ? description.trim() : existing.description,
        nextPrice,
        nextOriginal,
        discountPercent,
        nextStock,
        lowStockThreshold !== undefined ? Number(lowStockThreshold) : existing.low_stock_threshold,
        isFeatured !== undefined
          ? isFeatured === true || isFeatured === 'true'
            ? 1
            : 0
          : existing.is_featured,
        isTrending !== undefined
          ? isTrending === true || isTrending === 'true'
            ? 1
            : 0
          : existing.is_trending,
        isBestSeller !== undefined
          ? isBestSeller === true || isBestSeller === 'true'
            ? 1
            : 0
          : existing.is_best_seller,
        isActive !== undefined
          ? isActive === false || isActive === 'false'
            ? 0
            : 1
          : existing.is_active,
        id,
      ]
    );

    // Track manual stock adjustment if stock changed
    if (stockQuantity !== undefined && nextStock !== Number(existing.stock_quantity)) {
      const delta = nextStock - Number(existing.stock_quantity);
      await conn.query(
        `INSERT INTO inventory_transactions
         (product_id, change_type, quantity_change, previous_stock, new_stock, note, created_by)
         VALUES (?, 'ADJUSTMENT', ?, ?, ?, 'Updated via product edit', ?)`,
        [id, delta, existing.stock_quantity, nextStock, req.user.id]
      );
    }

    // Update images if new uploads or imageUrls provided
    const uploadedPaths = (req.files || []).map((f) => `/uploads/${f.filename}`);
    const hasImageUrlsField = imageUrls !== undefined;
    if (uploadedPaths.length > 0 || hasImageUrlsField) {
      const urlList = parseJsonArray(imageUrls).filter((u) => typeof u === 'string' && u.trim());
      const combined = [...urlList, ...uploadedPaths];
      if (combined.length > 0) {
        await conn.query('DELETE FROM product_images WHERE product_id = ?', [id]);
        for (let i = 0; i < combined.length; i++) {
          await conn.query(
            'INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order) VALUES (?, ?, ?, ?, ?)',
            [id, combined[i].trim(), `${name || existing.name} image ${i + 1}`, i === 0 ? 1 : 0, i]
          );
        }
      }
    }

    if (specifications !== undefined) {
      const specList = parseJsonArray(specifications);
      await conn.query('DELETE FROM product_specifications WHERE product_id = ?', [id]);
      for (let i = 0; i < specList.length; i++) {
        const s = specList[i];
        if (s?.specKey && s?.specValue) {
          await conn.query(
            'INSERT INTO product_specifications (product_id, spec_key, spec_value, sort_order) VALUES (?, ?, ?, ?)',
            [id, String(s.specKey).trim(), String(s.specValue).trim(), i]
          );
        }
      }
    }

    await conn.commit();

    const [updated] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Product updated successfully.',
      data: updated[0],
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    next(err);
  } finally {
    conn.release();
  }
};

const deleteProduct = async (req, res, next) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query('SELECT id FROM products WHERE id = ?', [id]);
    if (existing.length === 0) {
      throw new ApiError(404, 'Product not found.');
    }

    // If product appears in past orders, deactivate instead of deleting or preserve order_items via ON DELETE SET NULL
    await pool.query('DELETE FROM products WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Product deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getProducts,
  getSearchSuggestions,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
