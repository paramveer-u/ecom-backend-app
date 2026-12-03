const { pool } = require('../config/db');

const CATEGORY_KEYWORDS = [
  { keywords: ['smartphone', 'phone', 'mobile', 'iphone', 'galaxy'], slug: 'smartphones' },
  { keywords: ['laptop', 'macbook', 'notebook', 'ultrabook'], slug: 'laptops' },
  { keywords: ['tablet', 'ipad'], slug: 'tablets' },
  { keywords: ['headphone', 'earphone', 'earbud', 'airpod', 'audio'], slug: 'headphones' },
  { keywords: ['watch', 'smartwatch', 'wearable'], slug: 'smart-watches' },
  { keywords: ['camera', 'dslr', 'mirrorless', 'lens'], slug: 'cameras' },
  { keywords: ['gaming', 'controller', 'mouse', 'keyboard', 'headset'], slug: 'gaming-accessories' },
  { keywords: ['computer', 'ssd', 'hub', 'dock', 'webcam'], slug: 'computer-accessories' },
  { keywords: ['speaker', 'soundbar', 'bluetooth speaker'], slug: 'speakers' },
  { keywords: ['monitor', 'display', 'screen'], slug: 'monitors' },
];

const extractBudgetCeiling = (text) => {
  const match = text.match(/(?:under|below|less than|upto|up to|max|budget)\s*(?:rs\.?|inr|₹)?\s*([\d,]+)\s*(k)?/i);
  if (!match) return null;
  let value = Number(match[1].replace(/,/g, ''));
  if (Number.isNaN(value) || value <= 0) return null;
  if (match[2] && match[2].toLowerCase() === 'k') {
    value *= 1000;
  }
  return value;
};

const handleChatMessage = async (req, res, next) => {
  try {
    const rawMessage = String(req.body.message || '').trim();
    const msg = rawMessage.toLowerCase();
    const user = req.user || null;

    // 1. Order Tracking Intent
    const orderNumMatch = rawMessage.match(/EM-\d{4}-\d+/i);
    const isOrderIntent =
      Boolean(orderNumMatch) ||
      /\b(track|order|status|shipped|packed|delivered|delivery status|where is my)\b/i.test(msg);

    if (isOrderIntent && !/\b(delivery fee|delivery charge|free delivery|policy)\b/i.test(msg)) {
      if (orderNumMatch) {
        const orderNumber = orderNumMatch[0].toUpperCase();
        const [rows] = await pool.query(
          `SELECT id, order_number, user_id, order_status, payment_method, payment_status, total_amount, created_at, updated_at
           FROM orders WHERE order_number = ? LIMIT 1`,
          [orderNumber]
        );
        if (rows.length === 0) {
          return res.json({
            success: true,
            data: {
              reply: `I couldn't find an order with reference **${orderNumber}**. Please double-check the order number (e.g., EM-2026-1001).`,
              orders: [],
              products: [],
              suggestions: ['Track my recent orders', 'Show best-selling products', 'Delivery & return policy'],
            },
          });
        }
        const order = rows[0];
        if (user && user.role !== 'ADMIN' && order.user_id !== user.id) {
          return res.json({
            success: true,
            data: {
              reply: `Order **${orderNumber}** belongs to a different account. Please sign in with that account to view full tracking.`,
              orders: [],
              products: [],
            },
          });
        }
        return res.json({
          success: true,
          data: {
            reply: `Order **${order.order_number}** is currently **${order.order_status}** (Payment: ${order.payment_status}, Total: ₹${Number(order.total_amount).toLocaleString('en-IN')}).`,
            orders: user ? [order] : [],
            products: [],
            suggestions: ['Show my other orders', '7-day replacement policy', 'Browse laptops'],
          },
        });
      }

      if (!user) {
        return res.json({
          success: true,
          data: {
            reply: 'To track your personal orders, please sign in or share your order number (for example: `EM-2026-1001`).',
            orders: [],
            products: [],
            suggestions: ['Show featured electronics', 'Delivery & payment options', 'Browse smartphones'],
          },
        });
      }

      const [myOrders] = await pool.query(
        `SELECT id, order_number, order_status, payment_method, payment_status, total_amount, created_at, updated_at
         FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 3`,
        [user.id]
      );

      if (myOrders.length === 0) {
        const firstName = (user.full_name || user.fullName || 'there').split(' ')[0];
        return res.json({
          success: true,
          data: {
            reply: `Hi ${firstName}! You haven't placed any orders yet. Would you like recommendations from our catalog?`,
            orders: [],
            products: [],
            suggestions: ['Best-selling products', 'Top laptops', 'Smartphones under ₹80,000'],
          },
        });
      }

      const latest = myOrders[0];
      return res.json({
        success: true,
        data: {
          reply: `Here are your recent orders. Your latest order **${latest.order_number}** is currently **${latest.order_status}**:`,
          orders: myOrders,
          products: [],
          suggestions: ['7-day replacement policy', 'Show deals & discounts', 'Browse headphones'],
        },
      });
    }

    // 2. Store Policies / Shipping / Payment / Support
    if (/\b(delivery fee|shipping|free delivery|return|replace|replacement|refund|warranty|razorpay|cod|cash on delivery|payment|support|contact|email)\b/i.test(msg)) {
      return res.json({
        success: true,
        data: {
          reply:
            'Here are ElectroMart’s store policies:\n' +
            '• **Delivery**: ₹99 standard shipping, **FREE delivery** on orders ₹999 and above.\n' +
            '• **Payments**: Razorpay Online Payment (UPI, Cards, NetBanking) & Cash on Delivery (COD).\n' +
            '• **Returns**: 7-day replacement policy for eligible electronics.\n' +
            '• **Support**: Reach us anytime at `support@electromart.in`.',
          orders: [],
          products: [],
          suggestions: ['Track my order', 'Show top deals', 'Best laptops'],
        },
      });
    }

    // 3. Categories list
    if (/\b(categories|category|what do you sell|all sections)\b/i.test(msg)) {
      const [cats] = await pool.query(
        `SELECT c.name, c.slug, COUNT(p.id) AS product_count
         FROM categories c
         LEFT JOIN products p ON p.category_id = c.id AND p.is_active = 1
         GROUP BY c.id
         ORDER BY c.name ASC`
      );
      const list = cats.map((c) => `${c.name} (${c.product_count})`).join(', ');
      return res.json({
        success: true,
        data: {
          reply: `We carry ${cats.length} electronics categories: ${list}. Ask me about any category or budget!`,
          orders: [],
          products: [],
          suggestions: ['Best laptops', 'Headphones under ₹30,000', 'Smartphones'],
        },
      });
    }

    // 4. Product Search & Recommendations
    const budgetMax = extractBudgetCeiling(rawMessage);
    const matchedCat = CATEGORY_KEYWORDS.find((c) => c.keywords.some((kw) => msg.includes(kw)));
    const isDeals = /\b(deal|deals|discount|offer|offers|sale|cheap|budget)\b/i.test(msg);
    const isBest = /\b(best|top|popular|featured|trending|recommend|suggest|show|find|search|product)\b/i.test(msg);

    const conditions = ['p.is_active = 1'];
    const params = [];

    if (matchedCat) {
      conditions.push('c.slug = ?');
      params.push(matchedCat.slug);
    }
    if (budgetMax) {
      conditions.push('p.price <= ?');
      params.push(budgetMax);
    }

    // Extract brand or specific keyword if no category matched
    if (!matchedCat && !isDeals && !isBest && !budgetMax) {
      const words = rawMessage
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'show', 'want', 'need', 'buy', 'have', 'any', 'can', 'you'].includes(w.toLowerCase()));

      if (words.length > 0) {
        const likeClauses = words.slice(0, 3).map(() => '(p.name LIKE ? OR p.brand LIKE ? OR c.name LIKE ?)');
        conditions.push(`(${likeClauses.join(' OR ')})`);
        for (const w of words.slice(0, 3)) {
          const term = `%${w}%`;
          params.push(term, term, term);
        }
      }
    }

    const orderBy = isDeals
      ? 'p.discount_percent DESC, p.sales_count DESC'
      : 'p.is_featured DESC, p.sales_count DESC, p.rating_avg DESC';

    const [products] = await pool.query(
      `SELECT p.id, p.name, p.brand, p.price, p.original_price, p.discount_percent, p.stock_quantity, p.rating_avg,
              c.name AS category_name,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ${orderBy}
       LIMIT 4`,
      params
    );

    if (products.length > 0 && (matchedCat || budgetMax || isDeals || isBest || !/\b(hi|hello|hey|help)\b/i.test(msg))) {
      const intro = matchedCat
        ? `Here are top **${matchedCat.slug.replace('-', ' ')}**${budgetMax ? ` under ₹${budgetMax.toLocaleString('en-IN')}` : ''} in stock:`
        : budgetMax
          ? `Here are our top electronics under ₹${budgetMax.toLocaleString('en-IN')}:`
          : isDeals
            ? 'Here are the best discounted deals on ElectroMart right now:'
            : 'Here are matching products from ElectroMart:';

      return res.json({
        success: true,
        data: {
          reply: intro,
          products,
          orders: [],
          suggestions: ['Track my order', 'Show all categories', 'Delivery & returns'],
        },
      });
    }

    // 5. Greeting / Helpful Default
    const rawName = user ? (user.full_name || user.fullName || '') : '';
    const greetingName = rawName ? ` ${rawName.split(' ')[0]}` : '';
    return res.json({
      success: true,
      data: {
        reply: `Hi${greetingName}! I'm the **ElectroMart AI Assistant**. I can help you find laptops, smartphones, headphones, or deals by budget, track your orders (Packed, Shipped, Delivered), and answer shipping or payment questions.`,
        products: [],
        orders: [],
        suggestions: ['Track my order', 'Best laptops', 'Headphones under ₹30,000', 'Delivery & returns'],
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { handleChatMessage };
