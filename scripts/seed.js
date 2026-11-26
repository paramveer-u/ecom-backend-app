require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function seedDatabase() {
  const sqlPath = path.resolve(__dirname, '../../database/electromart.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });

  try {
    console.log('Executing database/electromart.sql...');
    await conn.query(sql);

    // Ensure known demo credentials have freshly hashed bcrypt passwords
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const customerHash = await bcrypt.hash('Customer@123', 10);

    await conn.query('UPDATE electromart_db.users SET password_hash = ? WHERE email = ?', [
      adminHash,
      'admin@electromart.in',
    ]);
    await conn.query('UPDATE electromart_db.users SET password_hash = ? WHERE email IN (?, ?)', [
      customerHash,
      'priya@example.com',
      'rohan@example.com',
    ]);

    console.log('Database seeded successfully!');
    console.log('Demo Admin: admin@electromart.in / Admin@123');
    console.log('Demo Customer: priya@example.com / Customer@123');
  } finally {
    await conn.end();
  }
}

seedDatabase().catch((err) => {
  console.error('Database seed failed:', err.message);
  process.exit(1);
});
