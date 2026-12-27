# GatherHall: Community Hall Booking & Management System

A web platform where citizens can browse community halls, check live availability, request a booking and pay an advance online, while administrators approve requests, manage halls, block maintenance dates and monitor usage and revenue.

**Stack:** React + Vite + Tailwind CSS · Node.js + Express · MySQL · JWT · Nodemailer · node-cron · PDFKit · Leaflet

---

## Features

**Citizens**
- Passwordless login with an email one-time password (OTP)
- Hall catalog with photos, capacity, amenities and an interactive Leaflet map
- Live availability calendar (booked and blocked dates are struck through)
- Booking request with date, time and guest count, plus an online advance payment
- Dashboard: active requests with a progress tracker, upcoming reservations, searchable booking history
- Self-service cancellation, and automatic release of requests that are not paid in time
- Download an official **booking permit** and **payment receipt** (PDF)

**Administrators**
- Request queue: approve or reject (with a reason), mark refunds processed
- Record the **balance** received at the venue (cash / UPI / card)
- Inventory control: add halls, edit details and pricing, hide a hall
- Maintenance scheduler: block dates for repairs or government use
- Analytics: revenue, outstanding balances, per-hall usage, 6-month chart, transaction log

**System**
- Role-based access control (citizen / admin), re-checked in the database on every admin request
- Concurrency locks that prevent double bookings, even under simultaneous requests
- Status emails: approved, rejected, request released, paid in full
- Rate limiting and lock-out on the login endpoints

> **Payments are simulated.** The advance is collected in a demo checkout window. No real money moves, and no payment gateway is connected.

---

## Project structure

```
community-hall-booking/
├── backend/
│   ├── server.js                 Express app: auth, halls, profile, startup
│   ├── routes/bookings.js        bookings, payments, cancellations, PDF downloads
│   ├── routes/admin.js           admin queue, inventory, maintenance, analytics
│   ├── jobs/expireUnpaid.js      node-cron: releases unpaid requests
│   ├── utils/                    emailService, pdf, rateLimit, config
│   ├── tests/security.test.js    automated RBAC / business-rule / concurrency tests
│   └── migrate-*.js              database migrations (safe to re-run)
├── frontend/src/
│   ├── App.jsx                   routes (/, /dashboard, /admin)
│   ├── components/               catalog, booking form, dashboards, modals
│   └── components/admin/         request queue, inventory, maintenance, analytics
└── docs/                         ARCHITECTURE.md, TEST_REPORT.md, database-schema.sql
```

---

## Getting started

**Prerequisites:** Node.js 20 or newer, MySQL 8.

### 1. Database
Create an empty database, then load the schema:
```
mysql -u root -p -e "CREATE DATABASE community_hall"
mysql -u root -p community_hall < docs/database-schema.sql
```
Upgrading an older install instead? Run the migrations once, in order:
```
cd backend
node migrate-week5.js && node migrate-week6.js && node migrate-balance.js
```

### 2. Backend
```
cd backend
npm install
```
Create `backend/.env` (never commit this file):
```
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=community_hall
JWT_SECRET=a-long-random-string
EMAIL_USER=yourgmail@gmail.com
EMAIL_PASS=your-gmail-app-password
ADVANCE_PERCENT=20
PAYMENT_TIMEOUT_MINUTES=30
FRONTEND_URL=http://localhost:5173
```
`EMAIL_PASS` is a Gmail **app password**, not your normal password. Then run:
```
node server.js        # http://localhost:5000
```

### 3. Frontend
```
cd frontend
npm install
npm run dev           # http://localhost:5173
```
To point the frontend at a different backend, set `VITE_API_URL` in `frontend/.env`.

### 4. Create an administrator
Log in once with your email, then promote it in MySQL:
```
UPDATE users SET role = 'ADMIN' WHERE email = 'you@example.com';
```
Log out and back in. The avatar menu now shows **Admin Console**.

---

## Booking lifecycle

```
citizen requests ─► pending + unpaid ─(pays advance)─► pending + paid ─(admin approves)─► approved
                        │                                   │                                │
                        │ not paid in 30 min                │ admin rejects                  │ citizen cancels
                        ▼                                   ▼                                ▼
                    cancelled (auto)                  rejected (+ refund due)          cancelled (+ refund due)
```
The advance (20% by default) is paid online. The balance is paid at the venue and recorded by the admin.

---

## Tests

With the backend running:
```
cd backend
node --test tests/security.test.js
```
The suite creates its own temporary hall and users, calls the real HTTP API, and deletes everything afterwards. It covers RBAC boundaries, business rules, login protection and double-booking concurrency. See `docs/TEST_REPORT.md`.

---

## API overview

`[login]` = valid token required. `[admin]` = token **and** ADMIN role (checked against the database).

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/request-otp` | public (rate limited) | email an OTP |
| POST | `/api/auth/verify-otp` | public (lock-out after 5 wrong tries) | exchange OTP for a JWT |
| PUT | `/api/users/profile` | login | change your name |
| GET | `/api/halls` | public | visible halls |
| GET | `/api/bookings/:hallId` | public | booked and blocked dates for the calendar |
| POST | `/api/bookings` | login | create a booking request |
| GET | `/api/bookings/my` | login | my bookings |
| POST | `/api/bookings/:id/cancel` | login (owner) | cancel a booking |
| GET | `/api/bookings/:id/permit` | login (owner) | permit PDF (approved bookings) |
| GET | `/api/bookings/:id/receipt` | login (owner) | receipt PDF (paid bookings) |
| POST | `/api/payments/start` | login (owner) | open a payment for the advance |
| POST | `/api/payments/confirm` | login (owner) | record the payment |
| GET | `/api/admin/bookings` | admin | all booking requests |
| POST | `/api/admin/bookings/:id/approve` | admin | approve (advance must be paid) |
| POST | `/api/admin/bookings/:id/reject` | admin | reject with optional reason |
| POST | `/api/admin/bookings/:id/refunded` | admin | mark a refund as processed |
| POST/DELETE | `/api/admin/bookings/:id/balance` | admin | record / undo the venue balance |
| GET/POST | `/api/admin/halls` | admin | list / add halls |
| PUT | `/api/admin/halls/:id` | admin | edit a hall |
| GET/POST | `/api/admin/maintenance` | admin | list / create blocked dates |
| DELETE | `/api/admin/maintenance/:id` | admin | remove a block |
| GET | `/api/admin/analytics` | admin | statistics and transaction log |
| POST | `/api/test-email` | admin | send a test email |

---

## Known limitations

- Payments are simulated; refunds are tracked as a status only.
- Login rate limits are held in memory, so they reset when the server restarts.
- One booking per hall per day.
- Emails need a Gmail app password; if sending fails, the action still succeeds and the error is logged.
