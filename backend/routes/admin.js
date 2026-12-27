// Week 6: administrator tools - request queue, inventory control, maintenance scheduler, analytics.
// Every route here is protected by authenticateToken + verifyAdmin (role must be ADMIN).

const { sendBookingStatusEmail } = require('../utils/emailService');

const ymd = (d) => {
  if (typeof d === 'string') return d.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const todayYmd = () => ymd(new Date());
const addDays = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return ymd(d); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const num = (v) => Number(v) || 0;

const MAX_BLOCK_DAYS = 366;
const BLOCK_TYPES = ['maintenance', 'government'];

// amenities are stored as a JSON array in the halls table
function readAmenities(raw) {
  if (Array.isArray(raw)) return raw;
  try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

// Validate + clean the hall form sent by the admin UI
function cleanHall(body) {
  const name = String(body.name || '').trim();
  const capacity = parseInt(body.capacity, 10);
  const price = Number(body.price_per_day);
  const amenities = (Array.isArray(body.amenities) ? body.amenities : []).map((a) => String(a).trim()).filter(Boolean);
  const hasCoord = (v) => v !== '' && v !== null && v !== undefined;
  const latitude = hasCoord(body.latitude) ? Number(body.latitude) : null;
  const longitude = hasCoord(body.longitude) ? Number(body.longitude) : null;

  if (!name || name.length > 100) return { error: 'Hall name is required (max 100 characters).' };
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) return { error: 'Capacity must be a whole number of at least 1.' };
  if (!Number.isFinite(price) || price <= 0) return { error: 'Price per day must be greater than 0.' };
  if ((latitude === null) !== (longitude === null)) return { error: 'Enter both latitude and longitude, or leave both empty.' };
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) return { error: 'Latitude must be between -90 and 90.' };
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) return { error: 'Longitude must be between -180 and 180.' };

  return { value: { name, capacity, price, amenities, latitude, longitude, isActive: body.is_active !== false } };
}

function registerAdminRoutes(app, db, authenticateToken, verifyAdmin) {
  const guard = [authenticateToken, verifyAdmin];

  /* ------------------------------------------------------------------ */
  /* 1. REQUEST MANAGEMENT QUEUE                                         */
  /* ------------------------------------------------------------------ */
  app.get('/api/admin/bookings', ...guard, async (req, res) => {
    try {
      const [rows] = await db.query(
        `SELECT b.id, b.hall_id, h.name AS hall_name, b.customer_name, u.email AS customer_email,
                b.booking_date, b.start_time, b.end_time, b.guests, b.status, b.payment_status,
                b.total_amount, b.advance_amount, b.admin_note, b.balance_received_at, b.balance_method, b.created_at
           FROM bookings b
           JOIN halls h ON h.id = b.hall_id
           LEFT JOIN users u ON u.id = b.user_id
          ORDER BY b.id DESC LIMIT 500`
      );
      res.json(rows.map((r) => ({
        ...r,
        booking_date: ymd(r.booking_date),
        total_amount: num(r.total_amount),
        advance_amount: num(r.advance_amount),
      })));
    } catch (error) {
      console.error('Admin bookings error:', error);
      res.status(500).json({ error: 'Failed to load booking requests.' });
    }
  });

  const loadBooking = async (id) => {
    const [rows] = await db.query(
      `SELECT b.id, b.status, b.payment_status, b.booking_date, b.start_time, b.end_time, b.guests,
              b.total_amount, b.advance_amount, h.name AS hall_name, u.email,
              COALESCE(u.full_name, b.customer_name) AS name
         FROM bookings b JOIN halls h ON h.id = b.hall_id LEFT JOIN users u ON u.id = b.user_id
        WHERE b.id = ?`,
      [id]
    );
    return rows[0];
  };

  app.post('/api/admin/bookings/:id/approve', ...guard, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    try {
      const booking = await loadBooking(id);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (booking.status !== 'pending') return res.status(400).json({ error: 'Only pending requests can be approved.' });
      if (booking.payment_status !== 'paid') return res.status(400).json({ error: 'The citizen has not paid the advance yet.' });
      if (ymd(booking.booking_date) < todayYmd()) return res.status(400).json({ error: 'This booking date has already passed.' });

      const [result] = await db.query(
        "UPDATE bookings SET status = 'approved', admin_note = NULL WHERE id = ? AND status = 'pending'", [id]
      );
      if (result.affectedRows === 0) return res.status(409).json({ error: 'This request was just updated by someone else.' });
      sendBookingStatusEmail(booking.email, 'approved', { ...booking, booking_date: ymd(booking.booking_date) }); // async alert
      res.json({ message: 'Request approved. The citizen has been emailed.' });
    } catch (error) {
      console.error('Approve error:', error);
      res.status(500).json({ error: 'Failed to approve the request.' });
    }
  });

  app.post('/api/admin/bookings/:id/reject', ...guard, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const reason = String(req.body.reason || '').trim().slice(0, 255);
    try {
      const booking = await loadBooking(id);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (booking.status !== 'pending') return res.status(400).json({ error: 'Only pending requests can be rejected.' });

      // A paid advance must be handed back
      const refund = booking.payment_status === 'paid';
      const [result] = await db.query(
        "UPDATE bookings SET status = 'rejected', admin_note = ?, payment_status = ? WHERE id = ? AND status = 'pending'",
        [reason || null, refund ? 'refund_pending' : booking.payment_status, id]
      );
      if (result.affectedRows === 0) return res.status(409).json({ error: 'This request was just updated by someone else.' });
      sendBookingStatusEmail(booking.email, 'rejected', { ...booking, booking_date: ymd(booking.booking_date) }, { reason, refund }); // async alert
      res.json({ message: refund ? 'Request rejected. The advance is marked for refund and the citizen was emailed.' : 'Request rejected. The citizen was emailed.' });
    } catch (error) {
      console.error('Reject error:', error);
      res.status(500).json({ error: 'Failed to reject the request.' });
    }
  });

  app.post('/api/admin/bookings/:id/refunded', ...guard, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    try {
      const [result] = await db.query(
        "UPDATE bookings SET payment_status = 'refunded' WHERE id = ? AND payment_status = 'refund_pending'", [id]
      );
      if (result.affectedRows === 0) return res.status(400).json({ error: 'There is no pending refund for this booking.' });
      res.json({ message: 'Refund marked as processed.' });
    } catch (error) {
      console.error('Refund error:', error);
      res.status(500).json({ error: 'Failed to update the refund.' });
    }
  });

  // The advance is paid online; the balance is collected at the venue and recorded here
  const BALANCE_METHODS = ['cash', 'upi', 'card', 'other'];

  app.post('/api/admin/bookings/:id/balance', ...guard, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const method = String(req.body.method || '');
    if (!BALANCE_METHODS.includes(method)) return res.status(400).json({ error: 'Please choose how the balance was paid.' });
    try {
      const [rows] = await db.query(
        `SELECT b.id, b.status, b.payment_status, b.booking_date, b.start_time, b.end_time, b.guests,
                b.total_amount, b.advance_amount, b.balance_received_at, h.name AS hall_name, u.email,
                COALESCE(u.full_name, b.customer_name) AS name
           FROM bookings b JOIN halls h ON h.id = b.hall_id LEFT JOIN users u ON u.id = b.user_id
          WHERE b.id = ?`,
        [id]
      );
      const b = rows[0];
      if (!b) return res.status(404).json({ error: 'Booking not found.' });
      if (b.status !== 'approved') return res.status(400).json({ error: 'The balance can only be recorded for approved bookings.' });
      if (b.payment_status !== 'paid') return res.status(400).json({ error: 'The advance has not been paid.' });
      if (num(b.total_amount) - num(b.advance_amount) <= 0) return res.status(400).json({ error: 'There is no balance due for this booking.' });
      if (b.balance_received_at) return res.status(400).json({ error: 'The balance is already recorded as received.' });

      const [result] = await db.query(
        "UPDATE bookings SET balance_received_at = NOW(), balance_method = ? WHERE id = ? AND status = 'approved' AND balance_received_at IS NULL",
        [method, id]
      );
      if (result.affectedRows === 0) return res.status(409).json({ error: 'This booking was just updated by someone else.' });
      const balance = num(b.total_amount) - num(b.advance_amount);
      sendBookingStatusEmail(b.email, 'paid_in_full', { ...b, booking_date: ymd(b.booking_date) }, { balance, method }); // async alert
      res.json({ message: 'Balance recorded as received. The citizen has been emailed a confirmation.' });
    } catch (error) {
      console.error('Balance error:', error);
      res.status(500).json({ error: 'Failed to record the balance. Did you run node migrate-balance.js?' });
    }
  });

  // Undo a mistaken "balance received"
  app.delete('/api/admin/bookings/:id/balance', ...guard, async (req, res) => {
    try {
      const [result] = await db.query(
        'UPDATE bookings SET balance_received_at = NULL, balance_method = NULL WHERE id = ? AND balance_received_at IS NOT NULL',
        [parseInt(req.params.id, 10)]
      );
      if (result.affectedRows === 0) return res.status(400).json({ error: 'No received balance to undo for this booking.' });
      res.json({ message: 'Balance marked as not received.' });
    } catch (error) {
      console.error('Undo balance error:', error);
      res.status(500).json({ error: 'Failed to undo.' });
    }
  });

  /* ------------------------------------------------------------------ */
  /* 2. INVENTORY CONTROL                                                */
  /* ------------------------------------------------------------------ */
  app.get('/api/admin/halls', ...guard, async (req, res) => {
    try {
      const [halls] = await db.query('SELECT * FROM halls ORDER BY id');
      res.json(halls.map((h) => ({
        ...h,
        price_per_day: num(h.price_per_day),
        amenities: readAmenities(h.amenities),
        is_active: Boolean(h.is_active),
      })));
    } catch (error) {
      console.error('Admin halls error:', error);
      res.status(500).json({ error: 'Failed to load halls.' });
    }
  });

  app.post('/api/admin/halls', ...guard, async (req, res) => {
    const { error, value: h } = cleanHall(req.body);
    if (error) return res.status(400).json({ error });
    try {
      const [result] = await db.query(
        'INSERT INTO halls (name, capacity, price_per_day, amenities, is_active, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [h.name, h.capacity, h.price, JSON.stringify(h.amenities), h.isActive, h.latitude, h.longitude]
      );
      res.status(201).json({ message: 'Hall added.', hall_id: result.insertId });
    } catch (err) {
      console.error('Add hall error:', err);
      res.status(500).json({ error: 'Failed to add the hall.' });
    }
  });

  app.put('/api/admin/halls/:id', ...guard, async (req, res) => {
    const { error, value: h } = cleanHall(req.body);
    if (error) return res.status(400).json({ error });
    try {
      const [result] = await db.query(
        `UPDATE halls SET name = ?, capacity = ?, price_per_day = ?, amenities = ?, is_active = ?,
                latitude = ?, longitude = ? WHERE id = ?`,
        [h.name, h.capacity, h.price, JSON.stringify(h.amenities), h.isActive, h.latitude, h.longitude, req.params.id]
      );
      if (result.affectedRows === 0) return res.status(404).json({ error: 'Hall not found.' });
      res.json({ message: 'Hall updated.' });
    } catch (err) {
      console.error('Update hall error:', err);
      res.status(500).json({ error: 'Failed to update the hall.' });
    }
  });

  /* ------------------------------------------------------------------ */
  /* 3. MAINTENANCE SCHEDULER                                            */
  /* ------------------------------------------------------------------ */
  app.get('/api/admin/maintenance', ...guard, async (req, res) => {
    try {
      const [rows] = await db.query(
        `SELECT m.id, m.hall_id, h.name AS hall_name, m.start_date, m.end_date, m.reason_type, m.note
           FROM maintenance_blocks m JOIN halls h ON h.id = m.hall_id
          ORDER BY m.start_date DESC, m.id DESC`
      );
      res.json(rows.map((r) => ({ ...r, start_date: ymd(r.start_date), end_date: ymd(r.end_date) })));
    } catch (error) {
      console.error('Maintenance list error:', error);
      res.status(500).json({ error: 'Failed to load blocked dates. Did you run node migrate-week6.js?' });
    }
  });

  app.post('/api/admin/maintenance', ...guard, async (req, res) => {
    const { hall_id, start_date, end_date, reason_type } = req.body;
    const note = String(req.body.note || '').trim().slice(0, 255);

    if (!hall_id) return res.status(400).json({ error: 'Please choose a hall.' });
    if (!isDate(start_date) || !isDate(end_date)) return res.status(400).json({ error: 'Please choose a start and end date.' });
    if (end_date < start_date) return res.status(400).json({ error: 'The end date cannot be before the start date.' });
    if (end_date < todayYmd()) return res.status(400).json({ error: 'You cannot block dates in the past.' });
    if (daysBetween(start_date, end_date) + 1 > MAX_BLOCK_DAYS) return res.status(400).json({ error: `A block can cover at most ${MAX_BLOCK_DAYS} days.` });
    if (!BLOCK_TYPES.includes(reason_type)) return res.status(400).json({ error: 'Please choose a reason.' });

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      // Lock the hall row first: bookings for this hall wait until this block is saved
      const [halls] = await connection.query('SELECT id FROM halls WHERE id = ? FOR UPDATE', [hall_id]);
      if (halls.length === 0) { await connection.rollback(); return res.status(404).json({ error: 'Hall not found.' }); }

      // Lock any live bookings in the range. If there are some, the admin must deal with them first.
      const [conflicts] = await connection.query(
        `SELECT id, booking_date, customer_name, status FROM bookings
          WHERE hall_id = ? AND booking_date BETWEEN ? AND ? AND status IN ('pending','approved')
          ORDER BY booking_date FOR UPDATE`,
        [hall_id, start_date, end_date]
      );
      if (conflicts.length > 0) {
        await connection.rollback();
        return res.status(409).json({
          error: `${conflicts.length} booking(s) already exist in this range. Reject or ask the citizens to cancel them first.`,
          conflicts: conflicts.map((c) => ({ id: c.id, date: ymd(c.booking_date), customer: c.customer_name, status: c.status })),
        });
      }

      const [overlap] = await connection.query(
        'SELECT id FROM maintenance_blocks WHERE hall_id = ? AND start_date <= ? AND end_date >= ? LIMIT 1',
        [hall_id, end_date, start_date]
      );
      if (overlap.length > 0) {
        await connection.rollback();
        return res.status(409).json({ error: 'These dates overlap a block that already exists for this hall.' });
      }

      await connection.query(
        'INSERT INTO maintenance_blocks (hall_id, start_date, end_date, reason_type, note, created_by) VALUES (?, ?, ?, ?, ?, ?)',
        [hall_id, start_date, end_date, reason_type, note || null, req.user.id]
      );
      await connection.commit();
      res.status(201).json({ message: 'Dates blocked. Citizens can no longer book them.' });
    } catch (error) {
      try { await connection.rollback(); } catch { /* ignore */ }
      console.error('Block dates error:', error);
      res.status(500).json({ error: 'Failed to block the dates.' });
    } finally {
      connection.release();
    }
  });

  app.delete('/api/admin/maintenance/:id', ...guard, async (req, res) => {
    try {
      const [result] = await db.query('DELETE FROM maintenance_blocks WHERE id = ?', [req.params.id]);
      if (result.affectedRows === 0) return res.status(404).json({ error: 'Block not found.' });
      res.json({ message: 'Block removed. The dates are open for booking again.' });
    } catch (error) {
      console.error('Remove block error:', error);
      res.status(500).json({ error: 'Failed to remove the block.' });
    }
  });

  /* ------------------------------------------------------------------ */
  /* 4. SYSTEM-WIDE ANALYTICS                                            */
  /* ------------------------------------------------------------------ */
  app.get('/api/admin/analytics', ...guard, async (req, res) => {
    try {
      const [[s]] = await db.query(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(status = 'pending'), 0) AS pending,
                COALESCE(SUM(status = 'approved'), 0) AS approved,
                COALESCE(SUM(status = 'rejected'), 0) AS rejected,
                COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
                COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN advance_amount ELSE 0 END), 0) AS revenue_collected,
                COALESCE(SUM(CASE WHEN payment_status = 'refund_pending' THEN advance_amount ELSE 0 END), 0) AS refunds_pending,
                COALESCE(SUM(CASE WHEN payment_status = 'refunded' THEN advance_amount ELSE 0 END), 0) AS refunded,
                COALESCE(SUM(CASE WHEN status = 'approved' THEN total_amount ELSE 0 END), 0) AS approved_value,
                COALESCE(SUM(CASE WHEN balance_received_at IS NOT NULL THEN total_amount - advance_amount ELSE 0 END), 0) AS balance_collected,
                COALESCE(SUM(CASE WHEN status = 'approved' AND payment_status = 'paid' AND balance_received_at IS NULL THEN total_amount - advance_amount ELSE 0 END), 0) AS balance_outstanding
           FROM bookings`
      );

      const [hallRows] = await db.query(
        `SELECT h.id, h.name, h.is_active,
                COUNT(CASE WHEN b.status = 'approved' THEN 1 END) AS approved_bookings,
                COUNT(CASE WHEN b.status = 'pending' THEN 1 END) AS pending_bookings,
                COALESCE(SUM(CASE WHEN b.payment_status = 'paid' THEN b.advance_amount ELSE 0 END), 0)
                  + COALESCE(SUM(CASE WHEN b.balance_received_at IS NOT NULL THEN b.total_amount - b.advance_amount ELSE 0 END), 0) AS revenue
           FROM halls h LEFT JOIN bookings b ON b.hall_id = h.id
          GROUP BY h.id, h.name, h.is_active
          ORDER BY revenue DESC, approved_bookings DESC`
      );
      const [usageRows] = await db.query(
        `SELECT hall_id,
                COUNT(DISTINCT CASE WHEN booking_date BETWEEN ? AND ? THEN booking_date END) AS last30,
                COUNT(DISTINCT CASE WHEN booking_date BETWEEN ? AND ? THEN booking_date END) AS next30
           FROM bookings WHERE status = 'approved' GROUP BY hall_id`,
        [addDays(-30), addDays(-1), addDays(0), addDays(29)]
      );
      const usage = new Map(usageRows.map((u) => [u.hall_id, u]));
      const halls = hallRows.map((h) => ({
        id: h.id,
        name: h.name,
        is_active: Boolean(h.is_active),
        approved_bookings: num(h.approved_bookings),
        pending_bookings: num(h.pending_bookings),
        revenue: num(h.revenue),
        usage_last_30: Math.round((num(usage.get(h.id)?.last30) / 30) * 100),
        usage_next_30: Math.round((num(usage.get(h.id)?.next30) / 30) * 100),
      }));

      // Last 6 months, with empty months filled in
      const first = new Date(); first.setDate(1); first.setMonth(first.getMonth() - 5);
      const [monthRows] = await db.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS bookings,
                COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN advance_amount ELSE 0 END), 0)
                  + COALESCE(SUM(CASE WHEN balance_received_at IS NOT NULL THEN total_amount - advance_amount ELSE 0 END), 0) AS revenue
           FROM bookings WHERE created_at >= ?
          GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month`,
        [`${ymd(first).slice(0, 8)}01`]
      );
      const byMonth = new Map(monthRows.map((m) => [m.month, m]));
      const monthly = [];
      for (let i = 0; i < 6; i++) {
        const d = new Date(first.getFullYear(), first.getMonth() + i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthly.push({ month: key, bookings: num(byMonth.get(key)?.bookings), revenue: num(byMonth.get(key)?.revenue) });
      }

      const [txRows] = await db.query(
        `(SELECT b.id AS booking_id, b.customer_name, h.name AS hall_name, b.advance_amount AS amount,
                 b.payment_status AS status, b.payment_ref AS reference, b.created_at AS occurred_at, 'Advance' AS kind
            FROM bookings b JOIN halls h ON h.id = b.hall_id
           WHERE b.payment_status IN ('paid', 'refund_pending', 'refunded'))
         UNION ALL
         (SELECT b.id, b.customer_name, h.name, b.total_amount - b.advance_amount,
                 'balance_received', CONCAT('BAL-', b.id), b.balance_received_at, 'Balance'
            FROM bookings b JOIN halls h ON h.id = b.hall_id
           WHERE b.balance_received_at IS NOT NULL)
         ORDER BY occurred_at DESC LIMIT 100`
      );

      res.json({
        summary: {
          total: num(s.total), pending: num(s.pending), approved: num(s.approved),
          rejected: num(s.rejected), cancelled: num(s.cancelled),
          advance_collected: num(s.revenue_collected), balance_collected: num(s.balance_collected),
          revenue_collected: num(s.revenue_collected) + num(s.balance_collected),
          balance_outstanding: num(s.balance_outstanding),
          refunds_pending: num(s.refunds_pending), refunded: num(s.refunded), approved_value: num(s.approved_value),
        },
        halls,
        monthly,
        transactions: txRows.map((t) => ({ ...t, amount: num(t.amount) })),
      });
    } catch (error) {
      console.error('Analytics error:', error);
      res.status(500).json({ error: 'Failed to load analytics.' });
    }
  });
}

module.exports = registerAdminRoutes;
