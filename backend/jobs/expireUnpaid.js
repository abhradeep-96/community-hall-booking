// Week 7: scheduled background task (node-cron).
// Every minute, cancel pending requests whose advance was not paid in time, so the date is released.
const cron = require('node-cron');
const { sendBookingStatusEmail } = require('../utils/emailService');
const { PAYMENT_TIMEOUT_MINUTES } = require('../utils/config');

const NOTE = 'Cancelled automatically: the advance was not paid in time.';

const ymd = (d) => (typeof d === 'string' ? d.slice(0, 10)
  : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);

async function releaseUnpaidBookings(db) {
  const [stale] = await db.query(
    `SELECT b.id, h.name AS hall_name, b.booking_date, b.start_time, b.end_time, b.guests,
            b.total_amount, b.advance_amount, u.email, COALESCE(u.full_name, b.customer_name) AS name
       FROM bookings b
       JOIN halls h ON h.id = b.hall_id
       LEFT JOIN users u ON u.id = b.user_id
      WHERE b.status = 'pending' AND b.payment_status = 'unpaid'
        AND b.created_at < DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
    [PAYMENT_TIMEOUT_MINUTES]
  );

  let released = 0;
  for (const b of stale) {
    // Re-check inside the UPDATE: if the citizen paid a split second ago, this changes nothing
    const [result] = await db.query(
      "UPDATE bookings SET status = 'cancelled', admin_note = ? WHERE id = ? AND status = 'pending' AND payment_status = 'unpaid'",
      [NOTE, b.id]
    );
    if (result.affectedRows === 1) {
      released += 1;
      sendBookingStatusEmail(b.email, 'expired', { ...b, booking_date: ymd(b.booking_date) }); // async, not awaited
    }
  }
  return released;
}

function startExpireUnpaidJob(db) {
  let running = false;
  const run = async () => {
    if (running) return; // never overlap two runs
    running = true;
    try {
      const n = await releaseUnpaidBookings(db);
      if (n > 0) console.log(`[cron] Released ${n} unpaid booking request(s)`);
    } catch (error) {
      console.error('[cron] Releasing unpaid bookings failed:', error.message);
    } finally {
      running = false;
    }
  };

  run(); // once at startup, then every minute
  cron.schedule('* * * * *', run);
  console.log(`[cron] Unpaid requests are released after ${PAYMENT_TIMEOUT_MINUTES} min (checked every minute)`);
}

module.exports = startExpireUnpaidJob;
module.exports.releaseUnpaidBookings = releaseUnpaidBookings;
