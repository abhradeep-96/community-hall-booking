// Week 5: bookings (login required), simulated advance payments, and self-service cancellation.
// Booking status flow:  pending -> approved | rejected   (admin decides in Week 6)
//                       pending/approved -> cancelled     (citizen cancels)
// Pending and approved bookings both HOLD the date, so nobody can double-book it.
const crypto = require('crypto');
const { buildPermitPdf, buildReceiptPdf, permitNumber, receiptNumber } = require('../utils/pdf');
const { PAYMENT_TIMEOUT_MINUTES } = require('../utils/config');

// "2026-10-30" in the server's local time (avoids the UTC date-shift bug)
const ymd = (d) => {
  if (typeof d === 'string') return d.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const todayYmd = () => ymd(new Date());

// Every date from start to end (YYYY-MM-DD strings), capped for safety
function eachDate(start, end, limit = 400) {
  const out = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (d <= last && out.length < limit) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function registerBookingRoutes(app, db, authenticateToken) {
  const ADVANCE_PERCENT = Number(process.env.ADVANCE_PERCENT) || 20;

  // --- MY BOOKINGS (citizen dashboard). Must be declared before "/:hallId" ---
  app.get('/api/bookings/my', authenticateToken, async (req, res) => {
    try {
      const [rows] = await db.query(
        `SELECT b.id, b.hall_id, h.name AS hall_name, b.booking_date, b.start_time, b.end_time,
                b.guests, b.status, b.payment_status, b.total_amount, b.advance_amount, b.admin_note, b.balance_received_at, b.balance_method, b.created_at,
                TIMESTAMPDIFF(SECOND, NOW(), DATE_ADD(b.created_at, INTERVAL ? MINUTE)) AS pay_seconds_left
           FROM bookings b JOIN halls h ON h.id = b.hall_id
          WHERE b.user_id = ?
          ORDER BY b.booking_date DESC, b.id DESC`,
        [PAYMENT_TIMEOUT_MINUTES, req.user.id]
      );
      res.json(rows.map((r) => ({
        ...r,
        booking_date: ymd(r.booking_date),
        total_amount: Number(r.total_amount),
        advance_amount: Number(r.advance_amount),
      })));
    } catch (error) {
      console.error('My bookings error:', error);
      res.status(500).json({ error: 'Failed to fetch your bookings' });
    }
  });

  // --- BOOKED / HELD DATES FOR A HALL (calendar) ---
  app.get('/api/bookings/:hallId', async (req, res) => {
    try {
      const [bookings] = await db.query(
        `SELECT booking_date FROM bookings WHERE hall_id = ? AND status IN ('pending','approved')`,
        [req.params.hallId]
      );
      // Dates the admin blocked for maintenance / official use look "taken" too
      const [blocks] = await db.query(
        'SELECT start_date, end_date FROM maintenance_blocks WHERE hall_id = ? AND end_date >= ?',
        [req.params.hallId, todayYmd()]
      );
      const dates = new Set(bookings.map((b) => ymd(b.booking_date)));
      for (const block of blocks) {
        const start = ymd(block.start_date) < todayYmd() ? todayYmd() : ymd(block.start_date);
        eachDate(start, ymd(block.end_date)).forEach((d) => dates.add(d));
      }
      res.json([...dates]);
    } catch (error) {
      console.error('Database error:', error);
      res.status(500).json({ error: 'Failed to fetch bookings' });
    }
  });

  // --- CREATE A BOOKING REQUEST (login required, with concurrency lock) ---
  app.post('/api/bookings', authenticateToken, async (req, res) => {
    const { hall_id, booking_date, start_time, end_time, guests } = req.body;
    const guestCount = parseInt(guests, 10);

    if (!hall_id || !/^\d{4}-\d{2}-\d{2}$/.test(booking_date || '')) {
      return res.status(400).json({ error: 'A hall and a valid date are required.' });
    }
    if (booking_date < todayYmd()) {
      return res.status(400).json({ error: 'You cannot book a date in the past.' });
    }
    if (!/^\d{2}:\d{2}$/.test(start_time || '') || !/^\d{2}:\d{2}$/.test(end_time || '') || end_time <= start_time) {
      return res.status(400).json({ error: 'End time must be after the start time.' });
    }
    if (!guestCount || guestCount < 1) {
      return res.status(400).json({ error: 'Please enter the number of guests.' });
    }

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      // Price and capacity come from the DB, never from the browser.
      // FOR UPDATE locks this hall's row, so booking requests (and admin date blocks) for the
      // same hall are processed one at a time. That makes the checks below race-free.
      const [halls] = await connection.query(
        'SELECT id, price_per_day, capacity FROM halls WHERE id = ? AND is_active = TRUE FOR UPDATE',
        [hall_id]
      );
      if (halls.length === 0) {
        await connection.rollback();
        return res.status(404).json({ error: 'Hall not found.' });
      }
      const hall = halls[0];
      if (guestCount > hall.capacity) {
        await connection.rollback();
        return res.status(400).json({ error: `This hall holds up to ${hall.capacity} guests.` });
      }

      const [users] = await connection.query('SELECT full_name, email FROM users WHERE id = ?', [req.user.id]);
      const customerName = users[0]?.full_name || users[0]?.email || 'Citizen';

      // Admin-blocked dates (repairs, government use) cannot be booked
      const [blocked] = await connection.query(
        'SELECT id FROM maintenance_blocks WHERE hall_id = ? AND start_date <= ? AND end_date >= ? LIMIT 1',
        [hall_id, booking_date, booking_date]
      );
      if (blocked.length > 0) {
        await connection.rollback();
        return res.status(409).json({ error: 'This date is not available (maintenance or official use).' });
      }

      // Concurrency lock: pending AND approved bookings both hold the date
      const [existing] = await connection.query(
        `SELECT id FROM bookings WHERE hall_id = ? AND booking_date = ? AND status IN ('pending','approved') FOR UPDATE`,
        [hall_id, booking_date]
      );
      if (existing.length > 0) {
        await connection.rollback();
        return res.status(409).json({ error: 'Sorry, this date was just booked by someone else!' });
      }

      const total = Number(hall.price_per_day);
      const advance = Math.max(1, Math.round(total * ADVANCE_PERCENT) / 100);

      const [result] = await connection.query(
        `INSERT INTO bookings
           (hall_id, user_id, customer_name, booking_date, start_time, end_time, guests,
            total_amount, advance_amount, status, payment_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid')`,
        [hall_id, req.user.id, customerName, booking_date, start_time, end_time, guestCount, total, advance]
      );

      await connection.commit();
      res.status(201).json({
        message: 'Booking request created.',
        booking: {
          id: result.insertId, status: 'pending', payment_status: 'unpaid',
          total_amount: total, advance_amount: advance,
        },
      });
    } catch (error) {
      try { await connection.rollback(); } catch { /* ignore */ }
      console.error('Booking transaction error:', error);
      res.status(500).json({ error: 'Failed to process booking' });
    } finally {
      connection.release();
    }
  });

  // --- PAYMENTS (simulated checkout: no real money moves) ---
  // Step 1: the server works out the advance from the database and opens a payment "order".
  app.post('/api/payments/start', authenticateToken, async (req, res) => {
    const bookingId = parseInt(req.body.booking_id, 10);
    try {
      const [rows] = await db.query(
        `SELECT b.*, h.name AS hall_name FROM bookings b JOIN halls h ON h.id = b.hall_id
          WHERE b.id = ? AND b.user_id = ?`,
        [bookingId, req.user.id]
      );
      const booking = rows[0];
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (booking.status !== 'pending') return res.status(400).json({ error: 'This booking is no longer awaiting payment.' });
      if (booking.payment_status === 'paid') return res.status(400).json({ error: 'The advance for this booking is already paid.' });
      if (ymd(booking.booking_date) < todayYmd()) return res.status(400).json({ error: 'This booking date has already passed.' });

      const orderId = `sim_order_${booking.id}_${crypto.randomBytes(4).toString('hex')}`;
      await db.query('UPDATE bookings SET payment_order_id = ? WHERE id = ?', [orderId, booking.id]);

      res.json({
        order_id: orderId,
        amount: Math.round(Number(booking.advance_amount) * 100), // paise
        currency: 'INR',
        booking_id: booking.id,
        hall_name: booking.hall_name,
      });
    } catch (error) {
      console.error('Payment start error:', error);
      res.status(500).json({ error: 'Could not start the payment. Please try again.' });
    }
  });

  // Step 2: the user pressed "Pay" in the checkout window -> record the payment
  app.post('/api/payments/confirm', authenticateToken, async (req, res) => {
    const { booking_id, order_id } = req.body;
    try {
      const [rows] = await db.query(
        'SELECT id, status, payment_order_id FROM bookings WHERE id = ? AND user_id = ?',
        [booking_id, req.user.id]
      );
      const booking = rows[0];
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (!order_id || booking.payment_order_id !== order_id) {
        return res.status(400).json({ error: 'This payment does not belong to this booking.' });
      }

      // If the booking was cancelled while the user was paying, the advance needs refunding
      const paymentStatus = booking.status === 'pending' ? 'paid' : 'refund_pending';
      await db.query(
        'UPDATE bookings SET payment_status = ?, payment_ref = ? WHERE id = ?',
        [paymentStatus, `sim_pay_${crypto.randomBytes(5).toString('hex')}`, booking.id]
      );
      res.json({ message: 'Payment recorded. Your request is now awaiting admin approval.', payment_status: paymentStatus });
    } catch (error) {
      console.error('Payment confirm error:', error);
      res.status(500).json({ error: 'Could not record the payment.' });
    }
  });

  // --- DIGITAL PERMIT / RECEIPT DOWNLOADS (owner only) ---
  const loadOwnBooking = async (id, userId) => {
    const [rows] = await db.query(
      `SELECT b.id, b.status, b.payment_status, b.booking_date, b.start_time, b.end_time, b.guests,
              b.total_amount, b.advance_amount, b.payment_ref, b.balance_received_at, b.balance_method,
              h.name AS hall_name, u.full_name, u.email
         FROM bookings b JOIN halls h ON h.id = b.hall_id LEFT JOIN users u ON u.id = b.user_id
        WHERE b.id = ? AND b.user_id = ?`,
      [id, userId]
    );
    return rows[0] ? { ...rows[0], booking_date: ymd(rows[0].booking_date) } : null;
  };

  const sendPdf = (res, doc, filename) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    doc.pipe(res);
  };

  app.get('/api/bookings/:id/permit', authenticateToken, async (req, res) => {
    try {
      const booking = await loadOwnBooking(parseInt(req.params.id, 10), req.user.id);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (booking.status !== 'approved') return res.status(400).json({ error: 'A permit is available once your booking is approved.' });
      sendPdf(res, buildPermitPdf(booking), `GatherHall-Permit-${permitNumber(booking)}.pdf`);
    } catch (error) {
      console.error('Permit error:', error);
      res.status(500).json({ error: 'Could not create the permit.' });
    }
  });

  app.get('/api/bookings/:id/receipt', authenticateToken, async (req, res) => {
    try {
      const booking = await loadOwnBooking(parseInt(req.params.id, 10), req.user.id);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (!['paid', 'refund_pending', 'refunded'].includes(booking.payment_status)) {
        return res.status(400).json({ error: 'A receipt is available once the advance is paid.' });
      }
      sendPdf(res, buildReceiptPdf(booking), `GatherHall-Receipt-${receiptNumber(booking)}.pdf`);
    } catch (error) {
      console.error('Receipt error:', error);
      res.status(500).json({ error: 'Could not create the receipt.' });
    }
  });

  // --- SELF-SERVICE CANCELLATION ---
  app.post('/api/bookings/:id/cancel', authenticateToken, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    try {
      const [rows] = await db.query(
        'SELECT id, status, payment_status, booking_date, balance_received_at FROM bookings WHERE id = ? AND user_id = ?',
        [id, req.user.id]
      );
      const booking = rows[0];
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (!['pending', 'approved'].includes(booking.status)) {
        return res.status(400).json({ error: 'Only pending or approved bookings can be cancelled.' });
      }
      if (ymd(booking.booking_date) < todayYmd()) {
        return res.status(400).json({ error: 'Past bookings cannot be cancelled.' });
      }
      if (booking.balance_received_at) {
        return res.status(400).json({ error: 'The balance has already been received. Please contact the hall management to cancel.' });
      }

      const refund = booking.payment_status === 'paid';
      await db.query(
        `UPDATE bookings SET status = 'cancelled', payment_status = ?
          WHERE id = ? AND status IN ('pending','approved')`,
        [refund ? 'refund_pending' : booking.payment_status, id]
      );
      res.json({
        message: refund
          ? 'Booking cancelled. Your advance has been marked for refund.'
          : 'Booking cancelled. The date has been released.',
        refund_pending: refund,
      });
    } catch (error) {
      console.error('Cancel error:', error);
      res.status(500).json({ error: 'Failed to cancel the booking.' });
    }
  });
}

module.exports = registerBookingRoutes;
