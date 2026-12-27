# GatherHall: Test Report (Week 8)

## 1. Scope and method

| Area | How it was tested |
|---|---|
| RBAC boundaries | Automated: real HTTP requests with no token, forged, expired, citizen and admin tokens against every protected endpoint |
| Business rules | Automated: validation, pricing, payment, approval, balance, cancellation, blocked dates, auto-release |
| Login security | Automated: OTP login, expiry, single use, brute-force lock-out, rate limiter |
| Concurrency locks | Automated: 15 simultaneous requests for one date, parallel requests for different dates, booking vs. maintenance block races |
| Mobile layout | Code audit and fixes (see section 5). **Not** screenshot-tested |

**Test suite:** `backend/tests/security.test.js` (Node's built-in test runner, no extra packages). It starts from an empty fixture set, creates its own hall and users, and removes them afterwards.

**Environment used for the recorded run:** Node.js 22, MariaDB 10.11 (MySQL-compatible), the real Express server, and the real migration scripts applied to a database that began in the pre-Week-5 shape. Emails could not be sent in that environment (no SMTP access).

## 2. Results

**23 tests, 23 passed.** The full suite was run repeatedly with the concurrency tests passing every time and no database deadlocks.

| Group | Tests | Highlights |
|---|---|---|
| RBAC: who may call what | 8 | every protected endpoint returns 401 without a token; garbage, forged-secret and expired tokens get 403; a citizen gets 403 on all 16 admin endpoints and nothing changes; one citizen cannot read, pay for, cancel or download another's booking (404); role cannot be escalated from the request body |
| Business rules | 8 | validation (past date, over capacity, bad times, unknown hall); server-side pricing ignores browser amounts; payment → approve → balance → permit/receipt flow; unpaid requests cannot be approved; rejected paid requests become refund-due; blocked dates cannot be booked and show in the calendar; cancelled dates are released; cron releases only old unpaid requests |
| Login (OTP) security | 3 | correct OTP logs in with the right role and works once; expired OTP refused; 5 wrong guesses lock the account even for the correct code |
| Concurrency locks | 3 | exactly **1 of 15** simultaneous bookings for the same date succeeds and the other 14 get a clean 409; 6 parallel bookings on different dates all succeed; 6 rounds of booking vs. block on the same date always produce exactly one winner |
| Rate limiter (unit) | 1 | allows up to the limit, blocks, expires, resets |

The OTP-request limit was also checked by hand against the running server: requests 1 to 5 were accepted and requests 6 and 7 returned 429, while a different address was unaffected.

## 3. Defects found and fixed

| # | Defect | Found by | Fix |
|---|---|---|---|
| 1 | **Booking and admin block could both claim one date.** In the first run, a citizen booking and an admin block for the same date both returned 201 | automated test | lock the hall row (`FOR UPDATE`) in both the booking and the block transaction |
| 2 | **A demoted admin kept admin access** for up to 7 days, because the role was read only from the token | automated test | `verifyAdmin` re-reads the role from the database |
| 3 | **A deleted admin's token still worked** on admin endpoints | automated test | same fix as #2 |
| 4 | **OTP could be guessed without limit**: 1,000,000 possible codes and unlimited attempts in the 10-minute window | code review, then test | 5 wrong guesses per address → OTP destroyed and address locked for 15 minutes |
| 5 | **No limit on OTP emails**, allowing inbox flooding and Gmail quota abuse | code review | 5 per address and 30 per IP per 15 minutes |
| 6 | OTPs were generated with `Math.random()`, which is not cryptographically secure | code review | `crypto.randomInt` |
| 7 | `POST /api/test-email` had no login check (it only emails the project's own address, but anyone could trigger it repeatedly) | code review | admin only |

Items 1–3 were all present in the code before this test run; the suite caught them on its first run, and the fixes were verified by the same tests.

## 4. Not covered / limitations

- Run on MariaDB 10.11, not MySQL 8. Locking behaviour is the same for these queries (InnoDB), but re-run the suite once on your own MySQL (`node --test tests/security.test.js`).
- Real Gmail delivery was not tested. The email text and triggers were unit-tested.
- The frontend was verified to compile and build, but its screens were not exercised in a browser by an automated tool.
- No load testing beyond 15 simultaneous requests, and no penetration testing.
- The switch to `crypto.randomInt` (defect 6) cannot be observed from outside the server; it was verified by code inspection.

## 5. Mobile responsiveness

Tailwind classes were reviewed on every screen and refactored mobile-first:
- navbar shrinks (smaller logo, wordmark and avatar pill) so it fits a 320 px screen
- modals use smaller padding and headings, and `dvh` units so mobile browser toolbars do not hide the buttons
- the booking calendar scales with its container instead of a fixed width (no sideways scroll on narrow phones)
- booking progress tracker becomes a vertical list on phones
- admin date pickers and result buttons stack on narrow screens
- the revenue chart hides its bar labels on phones; tables scroll inside their own container
- form text on phones is 16 px so iOS Safari does not zoom in when a field is selected

**Manual check to run (5 minutes):** open the site in Chrome, press F12, enable the device toolbar, and walk through each screen at 320, 375, 768 and 1280 px width: home, booking form (calendar and time fields), citizen dashboard, admin console (all four tabs). Nothing should scroll sideways, and every button should be reachable.

## 6. How to re-run

```
cd backend
node server.js                          # in one terminal
node --test tests/security.test.js      # in another
```
The suite deletes its own data. It also runs the unpaid-request release once, which cancels any old unpaid pending requests in your database (the cron job would do the same within a minute).
