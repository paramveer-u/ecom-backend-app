const nodemailer = require('nodemailer');
const { pool } = require('../config/db');

let cachedTransporter = null;
let usingEthereal = false;

const getAdminNotifyEmail = () =>
  process.env.ADMIN_NOTIFY_EMAIL || process.env.SMTP_USER || 'admin@electromart.in';

const getFromAddress = () =>
  process.env.SMTP_FROM || 'ElectroMart <support@electromart.in>';

const getTransporter = async () => {
  if (cachedTransporter) return cachedTransporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    cachedTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: Number(SMTP_PORT) === 465,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
    usingEthereal = false;
    return cachedTransporter;
  }

  // Fallback to Nodemailer Ethereal test account in development
  const testAccount = await nodemailer.createTestAccount();
  cachedTransporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
  usingEthereal = true;
  return cachedTransporter;
};

const sendMailSafe = async ({ to, subject, html, text }) => {
  if (!to) return;
  try {
    const transporter = await getTransporter();
    const info = await transporter.sendMail({
      from: getFromAddress(),
      to,
      subject,
      text,
      html,
    });
    if (usingEthereal) {
      const previewUrl = nodemailer.getTestMessageUrl(info);
      console.log(`[Email Notification] To: ${to} | Subject: "${subject}" | Preview: ${previewUrl}`);
    } else {
      console.log(`[Email Sent] To: ${to} | Subject: "${subject}" | MessageId: ${info.messageId}`);
    }
  } catch (err) {
    console.warn(`[Email Warning] Could not send to ${to} (${subject}): ${err.message}`);
  }
};

const formatInr = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const wrapEmailHtml = (title, bodyHtml) => `
  <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#F7F8FA; padding:24px; color:#17243B;">
    <div style="max-width:580px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:10px; overflow:hidden;">
      <div style="background:#17243B; color:#FFFFFF; padding:18px 24px;">
        <div style="font-size:18px; font-weight:700;">ElectroMart</div>
        <div style="font-size:12px; color:#CBD5E1; margin-top:2px;">${title}</div>
      </div>
      <div style="padding:22px 24px; line-height:1.6; font-size:14px;">
        ${bodyHtml}
      </div>
      <div style="background:#F7F8FA; padding:14px 24px; font-size:12px; color:#526078; border-top:1px solid #E2E8F0;">
        ElectroMart Electronics Pvt. Ltd. · support@electromart.in
      </div>
    </div>
  </div>
`;

const fetchOrderContext = async (orderId) => {
  const [rows] = await pool.query(
    `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
     FROM orders o
     JOIN users u ON u.id = o.user_id
     WHERE o.id = ? LIMIT 1`,
    [orderId]
  );
  return rows[0] || null;
};

const notifyOrderPlaced = async ({ orderId }) => {
  try {
    const order = await fetchOrderContext(orderId);
    if (!order) return;

    const amountStr = formatInr(order.total_amount);

    // Email to Customer
    await sendMailSafe({
      to: order.customer_email,
      subject: `Order Confirmed: ${order.order_number} (${amountStr})`,
      text: `Hi ${order.customer_name}, your ElectroMart order ${order.order_number} for ${amountStr} (${order.payment_method}) has been received. Current status: ${order.order_status}.`,
      html: wrapEmailHtml(
        'Order Confirmation',
        `<p>Hi <strong>${order.customer_name}</strong>,</p>
         <p>Thank you for shopping with ElectroMart! Your order <strong>${order.order_number}</strong> has been placed.</p>
         <p><strong>Total Amount:</strong> ${amountStr}<br/>
            <strong>Payment Method:</strong> ${order.payment_method}<br/>
            <strong>Order Status:</strong> ${order.order_status}</p>
         <p>We will notify you at every step (Packed, Shipped, Out for Delivery, Delivered).</p>`
      ),
    });

    // Email to Admin
    await sendMailSafe({
      to: getAdminNotifyEmail(),
      subject: `[Admin Alert] New Order ${order.order_number} — ${amountStr}`,
      text: `New order ${order.order_number} placed by ${order.customer_name} (${order.customer_email}) for ${amountStr} via ${order.payment_method}.`,
      html: wrapEmailHtml(
        'New Customer Order',
        `<p>A new order has been placed on ElectroMart.</p>
         <p><strong>Order #:</strong> ${order.order_number}<br/>
            <strong>Customer:</strong> ${order.customer_name} (${order.customer_email})<br/>
            <strong>Amount:</strong> ${amountStr}<br/>
            <strong>Payment:</strong> ${order.payment_method} (${order.payment_status})</p>`
      ),
    });
  } catch (err) {
    console.warn('[Email notifyOrderPlaced]', err.message);
  }
};

const notifyPaymentSuccess = async ({ orderId, paymentId }) => {
  try {
    const order = await fetchOrderContext(orderId);
    if (!order) return;

    const amountStr = formatInr(order.total_amount);

    // Email to Customer
    await sendMailSafe({
      to: order.customer_email,
      subject: `Payment Received: ${amountStr} for Order ${order.order_number}`,
      text: `Hi ${order.customer_name}, we received your payment of ${amountStr} (Ref: ${paymentId || 'Verified'}) for order ${order.order_number}. Your order is now Confirmed.`,
      html: wrapEmailHtml(
        'Payment Receipt',
        `<p>Hi <strong>${order.customer_name}</strong>,</p>
         <p>Your payment of <strong>${amountStr}</strong> for order <strong>${order.order_number}</strong> was successful!</p>
         <p><strong>Payment Reference:</strong> ${paymentId || 'Verified'}<br/>
            <strong>Order Status:</strong> Confirmed</p>`
      ),
    });

    // Email to Admin
    await sendMailSafe({
      to: getAdminNotifyEmail(),
      subject: `[Admin Alert] Payment Received ${amountStr} — ${order.order_number}`,
      text: `Payment of ${amountStr} received from ${order.customer_name} (${order.customer_email}) for order ${order.order_number}. Ref: ${paymentId || 'Verified'}.`,
      html: wrapEmailHtml(
        'Payment Received',
        `<p>Online payment captured for <strong>${order.order_number}</strong>.</p>
         <p><strong>Customer:</strong> ${order.customer_name} (${order.customer_email})<br/>
            <strong>Amount Paid:</strong> ${amountStr}<br/>
            <strong>Payment Ref:</strong> ${paymentId || 'Verified'}</p>`
      ),
    });
  } catch (err) {
    console.warn('[Email notifyPaymentSuccess]', err.message);
  }
};

const notifyOrderStatusChange = async ({ orderId, newStatus }) => {
  try {
    const order = await fetchOrderContext(orderId);
    if (!order) return;

    const amountStr = formatInr(order.total_amount);

    await sendMailSafe({
      to: order.customer_email,
      subject: `Order ${order.order_number} Update: ${newStatus}`,
      text: `Hi ${order.customer_name}, your order ${order.order_number} (${amountStr}) status is now: ${newStatus}. Payment Status: ${order.payment_status}.`,
      html: wrapEmailHtml(
        'Order Tracking Update',
        `<p>Hi <strong>${order.customer_name}</strong>,</p>
         <p>Your order <strong>${order.order_number}</strong> has a new tracking update:</p>
         <p style="font-size:16px; font-weight:700; color:#E66C3D;">Status: ${newStatus}</p>
         <p><strong>Order Total:</strong> ${amountStr}<br/>
            <strong>Payment Status:</strong> ${order.payment_status}</p>`
      ),
    });

    if (newStatus === 'Delivered' || newStatus === 'Cancelled') {
      await sendMailSafe({
        to: getAdminNotifyEmail(),
        subject: `[Admin Alert] Order ${order.order_number} marked ${newStatus}`,
        text: `Order ${order.order_number} (${order.customer_name}) is now ${newStatus}. Payment Status: ${order.payment_status}.`,
        html: wrapEmailHtml(
          `Order ${newStatus}`,
          `<p>Order <strong>${order.order_number}</strong> for ${order.customer_name} has been updated to <strong>${newStatus}</strong>.</p>
           <p><strong>Amount:</strong> ${amountStr} · <strong>Payment:</strong> ${order.payment_status}</p>`
        ),
      });
    }
  } catch (err) {
    console.warn('[Email notifyOrderStatusChange]', err.message);
  }
};

module.exports = {
  notifyOrderPlaced,
  notifyPaymentSuccess,
  notifyOrderStatusChange,
};
