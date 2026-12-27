// One-time, safe-to-re-run migration: lets the admin record that the balance was received.
// Usage:  node migrate-balance.js
require('dotenv').config();
const mysql = require('mysql2/promise');

const COLUMNS = [
  ['balance_received_at', 'DATETIME NULL'],
  ['balance_method', 'VARCHAR(20) NULL'],
];

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  try {
    const [cols] = await db.query(
      'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
      [process.env.DB_NAME, 'bookings']
    );
    const have = new Set(cols.map((c) => c.name.toLowerCase()));
    for (const [name, definition] of COLUMNS) {
      if (have.has(name)) { console.log(`  exists  ${name}`); continue; }
      await db.query(`ALTER TABLE bookings ADD COLUMN ${name} ${definition}`);
      console.log(`  added   ${name}`);
    }
    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
