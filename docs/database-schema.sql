-- GatherHall - reference database schema (final version, after all Week 5-8 migrations)
--
-- NOTE: this file was written from the columns the application code reads and writes.
-- If your own database differs in small details (for example column sizes), generate an exact copy with:
--     mysqldump -u root -p --no-data YOUR_DB_NAME > docs/database-schema.sql
--
-- Booking status:   pending -> approved | rejected   (admin decides)
--                   pending/approved -> cancelled    (citizen cancels, or the cron job releases an unpaid request)
-- Payment status:   unpaid -> paid -> refund_pending -> refunded

CREATE TABLE users (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(255) NOT NULL UNIQUE,
  full_name   VARCHAR(100) NULL,
  role        ENUM('CITIZEN','ADMIN') NOT NULL DEFAULT 'CITIZEN',   -- admins are promoted by hand in SQL
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE otps (                                                 -- one-time passwords for passwordless login
  id          INT AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(255) NOT NULL,
  otp         VARCHAR(10)  NOT NULL,
  expires_at  DATETIME     NOT NULL
);

CREATE TABLE halls (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(100)  NOT NULL,
  capacity       INT           NOT NULL,
  price_per_day  DECIMAL(10,2) NOT NULL,
  amenities      JSON          NULL,                              -- e.g. ["AC","Parking"]
  is_active      BOOLEAN       NOT NULL DEFAULT TRUE,             -- FALSE hides the hall from citizens
  latitude       DECIMAL(10,7) NULL,
  longitude      DECIMAL(10,7) NULL
);

CREATE TABLE bookings (
  id                   INT AUTO_INCREMENT PRIMARY KEY,
  hall_id              INT           NOT NULL,
  user_id              INT           NULL,
  customer_name        VARCHAR(100)  NOT NULL,
  booking_date         DATE          NOT NULL,
  start_time           TIME          NULL,
  end_time             TIME          NULL,
  guests               INT           NULL,
  status               VARCHAR(20)   NOT NULL DEFAULT 'pending',
  payment_status       VARCHAR(20)   NOT NULL DEFAULT 'unpaid',
  total_amount         DECIMAL(10,2) NOT NULL DEFAULT 0,            -- hall price at the time of booking
  advance_amount       DECIMAL(10,2) NOT NULL DEFAULT 0,            -- paid online (ADVANCE_PERCENT of the total)
  payment_order_id     VARCHAR(64)   NULL,
  payment_ref          VARCHAR(64)   NULL,
  admin_note           VARCHAR(255)  NULL,                          -- rejection reason / auto-cancel note
  balance_received_at  DATETIME      NULL,                          -- set when the admin records the venue payment
  balance_method       VARCHAR(20)   NULL,                          -- cash | upi | card | other
  created_at           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (hall_id) REFERENCES halls(id)
);

CREATE TABLE maintenance_blocks (                                   -- dates blocked for repairs or government use
  id           INT AUTO_INCREMENT PRIMARY KEY,
  hall_id      INT          NOT NULL,
  start_date   DATE         NOT NULL,
  end_date     DATE         NOT NULL,
  reason_type  VARCHAR(20)  NOT NULL DEFAULT 'maintenance',         -- maintenance | government
  note         VARCHAR(255) NULL,
  created_by   INT          NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_hall_dates (hall_id, start_date, end_date)
);
