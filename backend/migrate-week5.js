// One-time, safe-to-re-run migration for Week 5.   Usage:  node migrate-week5.js
require('dotenv').config();
const mysql = require('mysql2/promise');

// Older installs used different names for the two payment columns; rename them in place
const RENAMES = [
  ['razorpay_order_id', 'payment_order_id', 'VARCHAR(64) NULL'],
  ['razorpay_payment_id', 'payment_ref', 'VARCHAR(64) NULL'],
];

const COLUMNS = [
  ['user_id', 'INT NULL'],
  ['start_time', 'TIME NULL'],
  ['end_time', 'TIME NULL'],
  ['guests', 'INT NULL'],
  ['total_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0'],
  ['advance_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0'],
  ['payment_status', "VARCHAR(20) NOT NULL DEFAULT 'unpaid'"],
  ['payment_order_id', 'VARCHAR(64) NULL'],
  ['payment_ref', 'VARCHAR(64) NULL'],
  ['created_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP'],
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

    for (const [oldName, newName, definition] of RENAMES) {
      if (have.has(oldName) && !have.has(newName)) {
        await db.query(`ALTER TABLE bookings CHANGE COLUMN ${oldName} ${newName} ${definition}`);
        have.delete(oldName);
        have.add(newName);
        console.log(`  renamed ${oldName} -> ${newName}`);
      }
    }

    for (const [name, definition] of COLUMNS) {
      if (have.has(name)) { console.log(`  exists  ${name}`); continue; }
      await db.query(`ALTER TABLE bookings ADD COLUMN ${name} ${definition}`);
      console.log(`  added   ${name}`);
    }

    // status becomes plain text so we can use: pending / approved / rejected / cancelled
    await db.query("ALTER TABLE bookings MODIFY status VARCHAR(20) NOT NULL DEFAULT 'pending'");
    const [renamed] = await db.query("UPDATE bookings SET status = 'approved' WHERE status = 'booked'");
    console.log(`  status column updated (${renamed.affectedRows} old 'booked' rows -> 'approved')`);
    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
