# GatherHall: Architecture

## 1. System overview

```mermaid
flowchart LR
  subgraph Browser["Browser (React + Vite + Tailwind)"]
    UI["Catalog · Booking form · Citizen dashboard · Admin console"]
    MAP["Leaflet map"]
  end
  subgraph Server["Node.js + Express (port 5000)"]
    AUTH["Auth: OTP + JWT"]
    RBAC["Middleware: authenticateToken → verifyAdmin"]
    ROUTES["Routes: halls · bookings · payments · admin"]
    CRON["node-cron: release unpaid requests"]
    PDF["PDFKit: permit & receipt"]
    MAIL["Nodemailer: OTP & status emails"]
  end
  DB[("MySQL")]
  GMAIL["Gmail SMTP"]
  OSM["OpenStreetMap tiles"]

  UI -- "REST + JSON, Bearer JWT" --> AUTH
  UI --> RBAC --> ROUTES
  MAP --> OSM
  AUTH --> DB
  ROUTES --> DB
  CRON --> DB
  ROUTES --> PDF
  AUTH --> MAIL
  ROUTES --> MAIL
  CRON --> MAIL
  MAIL --> GMAIL
```

| Layer | Technology | Responsibility |
|---|---|---|
| Presentation | React, React Router, Tailwind CSS | screens, forms, route protection, calendar, map |
| API | Express 5 | validation, business rules, access control |
| Data | MySQL (mysql2 connection pool) | users, halls, bookings, maintenance blocks, OTPs |
| Background | node-cron | cancels unpaid requests every minute |
| Documents & mail | PDFKit, Nodemailer | permits, receipts, notification emails |

## 2. Database

```mermaid
erDiagram
  users ||--o{ bookings : "makes"
  halls ||--o{ bookings : "is booked in"
  halls ||--o{ maintenance_blocks : "is blocked by"
  users { int id PK
          string email UK
          string full_name
          enum role "CITIZEN | ADMIN" }
  halls { int id PK
          string name
          int capacity
          decimal price_per_day
          json amenities
          bool is_active
          decimal latitude
          decimal longitude }
  bookings { int id PK
             int hall_id FK
             int user_id FK
             date booking_date
             time start_time
             time end_time
             int guests
             string status "pending | approved | rejected | cancelled"
             string payment_status "unpaid | paid | refund_pending | refunded"
             decimal total_amount
             decimal advance_amount
             datetime balance_received_at }
  maintenance_blocks { int id PK
                       int hall_id FK
                       date start_date
                       date end_date
                       string reason_type "maintenance | government" }
```
The full schema is in `database-schema.sql`.

## 3. Key flows

### Passwordless login and JWT
1. The citizen enters an email. The server stores a 6-digit OTP (generated with `crypto.randomInt`) valid for 10 minutes and emails it.
2. The citizen submits the OTP. If it is correct, the server deletes it (single use), creates the user on first login (always role `CITIZEN`), and returns a JWT valid for 7 days.
3. The browser sends the JWT as `Authorization: Bearer …` on every protected request.

### Booking and payment

```mermaid
sequenceDiagram
  actor C as Citizen
  participant API as Express API
  participant DB as MySQL
  actor A as Admin
  C->>API: POST /api/bookings (date, time, guests)
  API->>DB: BEGIN, lock hall row, check blocks and bookings
  API->>DB: INSERT booking (pending, unpaid, price from DB)
  API-->>C: 201 booking + advance amount
  C->>API: POST /api/payments/start
  API-->>C: order id + amount (calculated by the server)
  C->>API: POST /api/payments/confirm (after the checkout window)
  API->>DB: payment_status = paid
  A->>API: POST /api/admin/bookings/:id/approve
  API->>DB: status = approved
  API-->>C: email "Booking approved" + permit PDF available
  A->>API: POST /api/admin/bookings/:id/balance (cash/UPI)
  API-->>C: email "Full payment received"
```

### Booking status

```mermaid
stateDiagram-v2
  [*] --> pending: citizen requests
  pending --> approved: admin approves (advance paid)
  pending --> rejected: admin rejects
  pending --> cancelled: citizen cancels / not paid in time (cron)
  approved --> cancelled: citizen cancels (before balance is received)
  rejected --> [*]
  cancelled --> [*]
  approved --> [*]: event date passes
```

## 4. Concurrency control (no double bookings)

Several people can click "book" for the same date at the same instant. Every booking runs in a database transaction that:

1. **locks the hall's row** (`SELECT … FROM halls WHERE id = ? FOR UPDATE`), so booking requests and admin date-blocks for one hall are handled one at a time;
2. checks whether the date is blocked for maintenance;
3. checks for an existing `pending` or `approved` booking on that date (`FOR UPDATE`);
4. inserts the booking and commits.

Pending bookings hold the date, so nobody can take it while the first citizen is paying. Requests for different halls do not wait for each other.

**Why lock the hall row?** An earlier version locked only the booking rows. Testing showed that an admin blocking a date and a citizen booking it at the same moment could *both* succeed. Locking the hall row in both code paths fixed it (see `TEST_REPORT.md`).

## 5. Security design

| Concern | Measure |
|---|---|
| Authentication | Passwordless OTP, single use, 10-minute expiry, cryptographically secure generator |
| Brute force | 5 wrong guesses per address in 15 minutes, then the OTP is destroyed and the address is locked out |
| OTP flooding | 5 OTP emails per address and 30 per IP in 15 minutes |
| Authorisation | `authenticateToken` verifies the JWT. `verifyAdmin` then **re-reads the role from the database**, so a demoted or deleted admin loses access immediately instead of after 7 days |
| Data ownership | Citizens can only read, pay for, cancel or download their own bookings (others get 404) |
| Price tampering | Prices and advances are calculated on the server. Amounts sent by the browser are ignored |
| Input validation | Dates, times, guest counts, hall fields and coordinates are validated on the server |
| Admin-only tools | All `/api/admin/*` routes, the legacy hall routes and `/api/test-email` |
| SQL injection | Every query uses parameter placeholders |
| Secrets | `.env` is git-ignored. Payments are simulated, so no payment-gateway secrets exist |

## 6. Background jobs and notifications

- **Unpaid-request release:** every minute, `pending` + `unpaid` bookings older than `PAYMENT_TIMEOUT_MINUTES` (default 30) become `cancelled` with an explanatory note, which frees the date. The update re-checks the status, so a request paid a split second earlier is never cancelled.
- **Emails** (Nodemailer / Gmail): OTP, approved, rejected (with reason and refund note), released, and paid in full. They are sent asynchronously, and a failure is logged but never blocks the action.
- **PDFs** (PDFKit): a booking permit (approved bookings) and a payment receipt (paid bookings), downloadable only by the booking's owner.

## 7. Frontend structure

- `/`: hall catalog with search, capacity filter and map popup
- `/dashboard`: citizen dashboard (protected route)
- `/admin`: admin console (protected route, role `ADMIN`)
- Shared `ModalShell`, `ProtectedRoute` and a small `apiFetch` helper. Tailwind uses a custom palette (sage, walnut, amber glow) and is mobile-first (`sm:` / `lg:` breakpoints).

## 8. Design decisions and limitations

- **Simulated payments** keep the project self-contained. The `/api/payments/start` and `/confirm` pair is where a real gateway (Razorpay or Stripe) would plug in, with server-side signature verification.
- **Balance at the venue:** only the advance is paid online. The admin records the balance, which keeps online payments simple and matches how many community halls work.
- **One booking per hall per day** keeps availability simple. Hourly slots would need a time-range overlap check.
- **In-memory rate limits** are enough for a single server. Several servers would need a shared store such as Redis.
