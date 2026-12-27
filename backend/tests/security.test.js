// Week 8: automated tests for RBAC boundaries, business rules and the double-booking locks.
//
// How to run (backend must be running on port 5000):
//     cd backend && node --test tests/security.test.js
//
// The tests create their own temporary hall and users (emails end in @gatherhall-test.invalid),
// hit the real HTTP API, and delete everything they created when they finish.
require('dotenv').config({ quiet: true });
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const jwt = require('jsonwebtoken');
const { createLimiter } = require('../utils/rateLimit');

const API = process.env.TEST_API_URL || 'http://localhost:5000';
const DOMAIN = '@gatherhall-test.invalid';

let db, hall, admin, citizenA, citizenB;
let nextDay = 40; // every test uses its own fresh date so tests never interfere

/* ---------- helpers ---------- */
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateIn = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return ymd(d); };
const freshDate = () => dateIn(nextDay++);

const tokenFor = (u, { secret = process.env.JWT_SECRET, expiresIn = '1h' } = {}) =>
  jwt.sign({ id: u.id, role: u.role }, secret, { expiresIn });

async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, body: json, text, contentType: res.headers.get('content-type') || '' };
}

const bookingBody = (date, o = {}) => ({ hall_id: hall.id, booking_date: date, start_time: '09:00', end_time: '14:00', guests: 50, ...o });
const book = (user, date, o) => api('POST', '/api/bookings', { token: user.token, body: bookingBody(date, o) });

async function makeUser(label, role) {
  const email = `${label}-${Date.now()}${DOMAIN}`;
  const [r] = await db.query('INSERT INTO users (email, full_name, role) VALUES (?, ?, ?)', [email, `Test ${label}`, role]);
  const user = { id: r.insertId, email, role };
  user.token = tokenFor(user);
  return user;
}
const activeBookingsOn = async (date) => {
  const [rows] = await db.query("SELECT id FROM bookings WHERE hall_id = ? AND booking_date = ? AND status IN ('pending','approved')", [hall.id, date]);
  return rows.length;
};
const blocksCovering = async (date) => {
  const [rows] = await db.query('SELECT id FROM maintenance_blocks WHERE hall_id = ? AND start_date <= ? AND end_date >= ?', [hall.id, date, date]);
  return rows.length;
};
async function paidBooking(user, date = freshDate()) {
  const created = await book(user, date);
  assert.equal(created.status, 201, `booking should be created, got ${created.status} ${created.text}`);
  const id = created.body.booking.id;
  const start = await api('POST', '/api/payments/start', { token: user.token, body: { booking_id: id } });
  assert.equal(start.status, 200);
  const confirm = await api('POST', '/api/payments/confirm', { token: user.token, body: { booking_id: id, order_id: start.body.order_id } });
  assert.equal(confirm.status, 200);
  return { id, date };
}

/* ---------- fixtures ---------- */
before(async () => {
  try { await fetch(`${API}/api/halls`); } catch { throw new Error(`The backend is not reachable at ${API}. Start it first (node server.js).`); }
  db = await mysql.createConnection({
    host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const [h] = await db.query(
    "INSERT INTO halls (name, capacity, price_per_day, amenities, is_active) VALUES ('ZZ Test Hall', 200, 1000, '[]', TRUE)"
  );
  hall = { id: h.insertId };
  admin = await makeUser('admin', 'ADMIN');
  citizenA = await makeUser('citizen-a', 'CITIZEN');
  citizenB = await makeUser('citizen-b', 'CITIZEN');
});

after(async () => {
  if (!db) return;
  await db.query('DELETE FROM bookings WHERE hall_id = ?', [hall.id]);
  await db.query('DELETE FROM maintenance_blocks WHERE hall_id = ?', [hall.id]);
  await db.query('DELETE FROM halls WHERE id = ?', [hall.id]);
  await db.query('DELETE FROM users WHERE email LIKE ?', [`%${DOMAIN}`]);
  await db.end();
});

/* =================================================================== */
describe('RBAC: who may call what', () => {
  let target; // a real pending booking, so a missing guard would actually change something

  before(async () => {
    const created = await book(citizenA, freshDate());
    target = created.body.booking.id;
  });

  const adminEndpoints = () => [
    ['GET', '/api/admin/bookings'],
    ['GET', '/api/admin/halls'],
    ['GET', '/api/admin/maintenance'],
    ['GET', '/api/admin/analytics'],
    ['POST', `/api/admin/bookings/${target}/approve`],
    ['POST', `/api/admin/bookings/${target}/reject`, { reason: 'x' }],
    ['POST', `/api/admin/bookings/${target}/refunded`],
    ['POST', `/api/admin/bookings/${target}/balance`, { method: 'cash' }],
    ['DELETE', `/api/admin/bookings/${target}/balance`],
    ['POST', '/api/admin/halls', { name: 'Hacked', capacity: 10, price_per_day: 1 }],
    ['PUT', `/api/admin/halls/${hall.id}`, { name: 'Hacked', capacity: 10, price_per_day: 1 }],
    ['POST', '/api/admin/maintenance', { hall_id: hall.id, start_date: dateIn(300), end_date: dateIn(301), reason_type: 'maintenance' }],
    ['DELETE', '/api/admin/maintenance/1'],
    ['POST', '/api/test-email'],
    ['POST', '/api/halls', { name: 'Hacked', capacity: 10, price_per_day: 1, amenities: [], is_active: true }],
    ['PUT', `/api/halls/${hall.id}`, { name: 'Hacked', capacity: 10, price_per_day: 1, amenities: [], is_active: true }],
  ];
  const citizenEndpoints = () => [
    ['GET', '/api/bookings/my'],
    ['POST', '/api/bookings', bookingBody(dateIn(500))],
    ['POST', `/api/bookings/${target}/cancel`],
    ['POST', '/api/payments/start', { booking_id: target }],
    ['POST', '/api/payments/confirm', { booking_id: target, order_id: 'x' }],
    ['GET', `/api/bookings/${target}/permit`],
    ['GET', `/api/bookings/${target}/receipt`],
    ['PUT', '/api/users/profile', { full_name: 'x' }],
  ];

  it('rejects every protected endpoint when no token is sent (401)', async () => {
    for (const [method, path, body] of [...adminEndpoints(), ...citizenEndpoints()]) {
      const r = await api(method, path, { body });
      assert.equal(r.status, 401, `${method} ${path} should be 401 without a token, got ${r.status}`);
    }
  });

  it('rejects garbage, wrong-secret and expired tokens (403)', async () => {
    const bad = {
      garbage: 'not.a.token',
      'wrong secret (forged ADMIN)': jwt.sign({ id: admin.id, role: 'ADMIN' }, 'some-other-secret', { expiresIn: '1h' }),
      expired: tokenFor(admin, { expiresIn: -60 }),
    };
    for (const [label, token] of Object.entries(bad)) {
      for (const [method, path, body] of [['GET', '/api/admin/bookings'], ['GET', '/api/bookings/my']]) {
        const r = await api(method, path, { token, body });
        assert.equal(r.status, 403, `${label} token on ${method} ${path} should be 403, got ${r.status}`);
      }
    }
  });

  it('blocks a citizen from EVERY admin endpoint (403) and changes nothing', async () => {
    for (const [method, path, body] of adminEndpoints()) {
      const r = await api(method, path, { token: citizenA.token, body });
      assert.equal(r.status, 403, `citizen calling ${method} ${path} should be 403, got ${r.status}`);
    }
    const [[row]] = await db.query('SELECT status, payment_status FROM bookings WHERE id = ?', [target]);
    assert.equal(row.status, 'pending');
    const [[h]] = await db.query('SELECT name FROM halls WHERE id = ?', [hall.id]);
    assert.equal(h.name, 'ZZ Test Hall');
  });

  it('cannot be escalated by sending a role in the request', async () => {
    const r = await api('POST', `/api/admin/bookings/${target}/approve`, { token: citizenA.token, body: { role: 'ADMIN' } });
    assert.equal(r.status, 403);
  });

  it('lets an admin use the admin endpoints (200)', async () => {
    for (const path of ['/api/admin/bookings', '/api/admin/halls', '/api/admin/maintenance', '/api/admin/analytics']) {
      const r = await api('GET', path, { token: admin.token });
      assert.equal(r.status, 200, `admin GET ${path} should be 200, got ${r.status} ${r.text.slice(0, 120)}`);
    }
  });

  it("stops using a demoted admin's old token (role is re-checked in the database)", async () => {
    const temp = await makeUser('temp-admin', 'ADMIN');
    assert.equal((await api('GET', '/api/admin/halls', { token: temp.token })).status, 200);
    await db.query("UPDATE users SET role = 'CITIZEN' WHERE id = ?", [temp.id]);
    const r = await api('GET', '/api/admin/halls', { token: temp.token });
    assert.equal(r.status, 403, `a demoted admin's token must stop working, got ${r.status}`);
  });

  it("stops using a deleted user's token on admin endpoints", async () => {
    const temp = await makeUser('gone-admin', 'ADMIN');
    await db.query('DELETE FROM users WHERE id = ?', [temp.id]);
    const r = await api('GET', '/api/admin/halls', { token: temp.token });
    assert.equal(r.status, 403, `a deleted admin's token must stop working, got ${r.status}`);
  });

  it("keeps one citizen away from another citizen's booking", async () => {
    const { id } = await paidBooking(citizenA);
    const attempts = [
      ['POST', `/api/bookings/${id}/cancel`],
      ['POST', '/api/payments/start', { booking_id: id }],
      ['POST', '/api/payments/confirm', { booking_id: id, order_id: 'sim_order_x' }],
      ['GET', `/api/bookings/${id}/permit`],
      ['GET', `/api/bookings/${id}/receipt`],
    ];
    for (const [method, path, body] of attempts) {
      const r = await api(method, path, { token: citizenB.token, body });
      assert.equal(r.status, 404, `citizen B on ${method} ${path} should get 404, got ${r.status}`);
    }
    const mine = await api('GET', '/api/bookings/my', { token: citizenB.token });
    assert.ok(!mine.body.some((b) => b.id === id), "B's list must not contain A's booking");
    const [[row]] = await db.query('SELECT status FROM bookings WHERE id = ?', [id]);
    assert.equal(row.status, 'pending');
  });
});

/* =================================================================== */
describe('Business rules', () => {
  it('validates the booking request', async () => {
    assert.equal((await book(citizenA, dateIn(-1))).status, 400, 'past date');
    assert.equal((await book(citizenA, freshDate(), { guests: 201 })).status, 400, 'more guests than capacity');
    assert.equal((await book(citizenA, freshDate(), { guests: 0 })).status, 400, 'zero guests');
    assert.equal((await book(citizenA, freshDate(), { start_time: '14:00', end_time: '09:00' })).status, 400, 'end before start');
    assert.equal((await book(citizenA, 'tomorrow')).status, 400, 'bad date format');
    assert.equal((await book(citizenA, freshDate(), { hall_id: 999999 })).status, 404, 'unknown hall');
  });

  it('calculates the price on the server and ignores amounts sent by the browser', async () => {
    const date = freshDate();
    const created = await book(citizenA, date, { total_amount: 1, advance_amount: 1, price_per_day: 1 });
    assert.equal(created.status, 201);
    assert.equal(created.body.booking.total_amount, 1000);
    assert.equal(created.body.booking.advance_amount, 200);
    const start = await api('POST', '/api/payments/start', { token: citizenA.token, body: { booking_id: created.body.booking.id, amount: 1 } });
    assert.equal(start.body.amount, 20000, 'payment amount is in paise and comes from the database');
  });

  it('runs the full payment -> approve -> balance -> documents flow', async () => {
    const { id } = await paidBooking(citizenA);

    assert.equal((await api('GET', `/api/bookings/${id}/permit`, { token: citizenA.token })).status, 400, 'no permit before approval');

    const receipt = await api('GET', `/api/bookings/${id}/receipt`, { token: citizenA.token });
    assert.equal(receipt.status, 200);
    assert.match(receipt.contentType, /application\/pdf/);
    assert.match(receipt.text.slice(0, 5), /%PDF/);

    assert.equal((await api('POST', `/api/admin/bookings/${id}/balance`, { token: admin.token, body: { method: 'cash' } })).status, 400, 'balance only for approved bookings');
    assert.equal((await api('POST', `/api/admin/bookings/${id}/approve`, { token: admin.token })).status, 200);
    assert.equal((await api('POST', `/api/admin/bookings/${id}/approve`, { token: admin.token })).status, 400, 'cannot approve twice');

    const permit = await api('GET', `/api/bookings/${id}/permit`, { token: citizenA.token });
    assert.equal(permit.status, 200);
    assert.match(permit.contentType, /application\/pdf/);

    assert.equal((await api('POST', `/api/admin/bookings/${id}/balance`, { token: admin.token, body: { method: 'bitcoin' } })).status, 400, 'unknown payment method');
    assert.equal((await api('POST', `/api/admin/bookings/${id}/balance`, { token: admin.token, body: { method: 'upi' } })).status, 200);
    assert.equal((await api('POST', `/api/admin/bookings/${id}/balance`, { token: admin.token, body: { method: 'upi' } })).status, 400, 'balance only once');

    const cancel = await api('POST', `/api/bookings/${id}/cancel`, { token: citizenA.token });
    assert.equal(cancel.status, 400, 'cannot self-cancel once the balance is received');

    assert.equal((await api('DELETE', `/api/admin/bookings/${id}/balance`, { token: admin.token })).status, 200, 'undo works');
    assert.equal((await api('POST', `/api/bookings/${id}/cancel`, { token: citizenA.token })).status, 200, 'cancel works again after undo');
  });

  it('refuses to approve an unpaid request, and refunds a rejected paid one', async () => {
    const unpaid = (await book(citizenA, freshDate())).body.booking.id;
    assert.equal((await api('POST', `/api/admin/bookings/${unpaid}/approve`, { token: admin.token })).status, 400);

    const { id } = await paidBooking(citizenA);
    assert.equal((await api('POST', `/api/admin/bookings/${id}/reject`, { token: admin.token, body: { reason: 'Test reason' } })).status, 200);
    const [[row]] = await db.query('SELECT status, payment_status, admin_note FROM bookings WHERE id = ?', [id]);
    assert.deepEqual([row.status, row.payment_status, row.admin_note], ['rejected', 'refund_pending', 'Test reason']);
    assert.equal((await api('POST', `/api/bookings/${id}/cancel`, { token: citizenA.token })).status, 400, 'rejected booking cannot be cancelled');
  });

  it('rejects wrong or repeated payments', async () => {
    const id = (await book(citizenA, freshDate())).body.booking.id;
    const start = await api('POST', '/api/payments/start', { token: citizenA.token, body: { booking_id: id } });
    assert.equal((await api('POST', '/api/payments/confirm', { token: citizenA.token, body: { booking_id: id, order_id: 'sim_order_fake' } })).status, 400);
    assert.equal((await api('POST', '/api/payments/confirm', { token: citizenA.token, body: { booking_id: id, order_id: start.body.order_id } })).status, 200);
    assert.equal((await api('POST', '/api/payments/start', { token: citizenA.token, body: { booking_id: id } })).status, 400, 'cannot pay twice');
  });

  it('releases a date when its booking is cancelled', async () => {
    const date = freshDate();
    const first = await book(citizenA, date);
    assert.equal(first.status, 201);
    assert.equal((await book(citizenB, date)).status, 409);
    assert.equal((await api('POST', `/api/bookings/${first.body.booking.id}/cancel`, { token: citizenA.token })).status, 200);
    assert.equal((await book(citizenB, date)).status, 201, 'the date is free again');
  });

  it('keeps blocked dates unbookable and shows them in the calendar', async () => {
    const date = freshDate();
    const block = await api('POST', '/api/admin/maintenance', { token: admin.token, body: { hall_id: hall.id, start_date: date, end_date: date, reason_type: 'maintenance' } });
    assert.equal(block.status, 201);
    assert.equal((await book(citizenA, date)).status, 409, 'blocked date cannot be booked');
    const cal = await api('GET', `/api/bookings/${hall.id}`);
    assert.ok(cal.body.includes(date), 'blocked date appears as unavailable in the calendar');

    const taken = freshDate();
    assert.equal((await book(citizenA, taken)).status, 201);
    const clash = await api('POST', '/api/admin/maintenance', { token: admin.token, body: { hall_id: hall.id, start_date: taken, end_date: taken, reason_type: 'government' } });
    assert.equal(clash.status, 409, 'cannot block a date that already has a booking');
    assert.ok(clash.body.conflicts.length >= 1);

    const [[row]] = await db.query('SELECT id FROM maintenance_blocks WHERE hall_id = ? AND start_date = ?', [hall.id, date]);
    assert.equal((await api('DELETE', `/api/admin/maintenance/${row.id}`, { token: admin.token })).status, 200);
    assert.equal((await book(citizenB, date)).status, 201, 'date is bookable again after the block is removed');
  });

  it('auto-releases unpaid requests after the payment window (cron job logic)', async () => {
    const { releaseUnpaidBookings } = require('../jobs/expireUnpaid');
    const mk = async (date, payment, minutesOld) => {
      const [r] = await db.query(
        `INSERT INTO bookings (hall_id, user_id, customer_name, booking_date, status, payment_status, total_amount, advance_amount, created_at)
         VALUES (?, ?, 'Test', ?, 'pending', ?, 1000, 200, DATE_SUB(NOW(), INTERVAL ? MINUTE))`,
        [hall.id, citizenA.id, date, payment, minutesOld]
      );
      return r.insertId;
    };
    const oldUnpaid = await mk(freshDate(), 'unpaid', 600);
    const freshUnpaid = await mk(freshDate(), 'unpaid', 0);
    const oldPaid = await mk(freshDate(), 'paid', 600);

    await releaseUnpaidBookings(db);

    const status = async (id) => (await db.query('SELECT status, admin_note FROM bookings WHERE id = ?', [id]))[0][0];
    assert.equal((await status(oldUnpaid)).status, 'cancelled', 'old unpaid request is released');
    assert.match((await status(oldUnpaid)).admin_note, /automatically/);
    assert.equal((await status(freshUnpaid)).status, 'pending', 'a fresh request is left alone');
    assert.equal((await status(oldPaid)).status, 'pending', 'a paid request is never auto-cancelled');
  });
});

/* =================================================================== */
describe('Concurrency locks (no double bookings)', () => {
  it('lets exactly ONE of 15 simultaneous requests for the same hall and date win', async () => {
    const date = freshDate();
    const users = [citizenA, citizenB];
    const results = await Promise.all(Array.from({ length: 15 }, (_, i) => book(users[i % 2], date)));

    const codes = results.map((r) => r.status);
    const wins = codes.filter((c) => c === 201).length;
    const clean = codes.filter((c) => c === 409).length;
    assert.equal(wins, 1, `exactly one request should win, got ${wins}. Codes: ${codes.join(',')}`);
    assert.equal(clean, 14, `the other 14 should get a clean 409 "date taken", got codes: ${codes.join(',')}`);
    assert.equal(await activeBookingsOn(date), 1, 'only one active booking row exists for the date');
  });

  it('lets simultaneous requests for DIFFERENT dates all succeed', async () => {
    const dates = Array.from({ length: 6 }, () => freshDate());
    const results = await Promise.all(dates.map((d, i) => book(i % 2 ? citizenA : citizenB, d)));
    assert.deepEqual(results.map((r) => r.status), dates.map(() => 201), results.map((r) => r.text).join(' | '));
  });

  it('never lets a booking and a maintenance block both claim the same date', async () => {
    for (let round = 1; round <= 6; round++) {
      const date = freshDate();
      const [booking, block] = await Promise.all([
        book(citizenA, date),
        api('POST', '/api/admin/maintenance', { token: admin.token, body: { hall_id: hall.id, start_date: date, end_date: date, reason_type: 'maintenance' } }),
      ]);
      const bookings = await activeBookingsOn(date);
      const blocks = await blocksCovering(date);
      assert.ok(!(bookings > 0 && blocks > 0), `round ${round}: booking(${booking.status}) and block(${block.status}) both exist for ${date}`);
      const outcomes = [booking.status, block.status].sort().join('+');
      assert.ok(['201+409'].includes(outcomes), `round ${round}: expected exactly one winner (201+409) but got booking=${booking.status}, block=${block.status}`);
    }
  });
});

/* =================================================================== */
describe('Login (OTP) security', () => {
  const putOtp = async (email, otp, expiresSql = 'DATE_ADD(NOW(), INTERVAL 10 MINUTE)') => {
    await db.query('DELETE FROM otps WHERE email = ?', [email]);
    await db.query(`INSERT INTO otps (email, otp, expires_at) VALUES (?, ?, ${expiresSql})`, [email, otp]);
  };
  const verify = (email, otp) => api('POST', '/api/auth/verify-otp', { body: { email, otp } });

  it('logs in with the right OTP, issues a token with the right role, and the OTP works only once', async () => {
    const email = `otp-new-${Date.now()}${DOMAIN}`;
    await putOtp(email, '123456');
    const ok = await verify(email, '123456');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.role, 'CITIZEN', 'brand-new accounts are always citizens');
    const decoded = jwt.verify(ok.body.token, process.env.JWT_SECRET);
    assert.deepEqual([decoded.id, decoded.role], [ok.body.user.id, 'CITIZEN']);
    assert.equal((await verify(email, '123456')).status, 400, 'an OTP cannot be reused');

    await putOtp(admin.email, '654321');
    const adminLogin = await verify(admin.email, '654321');
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.user.role, 'ADMIN', 'an existing admin keeps the ADMIN role');
  });

  it('rejects an expired OTP', async () => {
    const email = `otp-old-${Date.now()}${DOMAIN}`;
    await putOtp(email, '111111', 'DATE_SUB(NOW(), INTERVAL 1 MINUTE)');
    assert.equal((await verify(email, '111111')).status, 400);
  });

  it('locks out OTP guessing after 5 wrong attempts, even for the right code', async () => {
    const email = `otp-guess-${Date.now()}${DOMAIN}`;
    await putOtp(email, '424242');
    for (let i = 1; i <= 5; i++) {
      assert.equal((await verify(email, String(100000 + i))).status, 400, `wrong guess ${i}`);
    }
    const locked = await verify(email, '424242'); // the CORRECT code, but too late
    assert.equal(locked.status, 429, `the 6th attempt must be locked out, got ${locked.status}`);
    const [rows] = await db.query('SELECT id FROM otps WHERE email = ?', [email]);
    assert.equal(rows.length, 0, 'the OTP is destroyed once the account is locked');
  });
});

describe('Rate limiter (unit)', () => {
  it('allows up to the limit, then blocks, then forgets after the window', async () => {
    const limiter = createLimiter({ max: 3, windowMs: 80 });
    assert.deepEqual([1, 2, 3, 4].map(() => limiter.hit('k')), [true, true, true, false]);
    assert.equal(limiter.isBlocked('k'), true);
    assert.equal(limiter.hit('other'), true, 'keys are independent');
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(limiter.isBlocked('k'), false, 'the window has expired');
    limiter.hit('k'); limiter.reset('k');
    assert.equal(limiter.isBlocked('k'), false, 'reset clears the counter');
  });
});
