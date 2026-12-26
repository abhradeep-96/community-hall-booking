// One-time, safe-to-re-run migration for Week 6.   Usage:  node migrate-week6.js
require('dotenv').config();
const mysql = require('mysql2/promise');

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  try {
    // Dates the admin has blocked for repairs or government use
    await db.query(`
      CREATE TABLE IF NOT EXISTS maintenance_blocks (
        id INT AUTO_INCREMENT PRIMARY KEY,
        hall_id INT NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        reason_type VARCHAR(20) NOT NULL DEFAULT 'maintenance',
        note VARCHAR(255) NULL,
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_hall_dates (hall_id, start_date, end_date)
      )`);
    console.log('  ready   maintenance_blocks table');

    // Optional reason the admin gives when rejecting a request
    const [cols] = await db.query(
      'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
      [process.env.DB_NAME, 'bookings']
    );
    if (cols.some((c) => c.name.toLowerCase() === 'admin_note')) {
      console.log('  exists  bookings.admin_note');
    } else {
      await db.query('ALTER TABLE bookings ADD COLUMN admin_note VARCHAR(255) NULL');
      console.log('  added   bookings.admin_note');
    }
    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
