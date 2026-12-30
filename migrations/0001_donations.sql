CREATE TABLE donations (
  order_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'created',
  amount_cents INTEGER NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  resource_id INTEGER,
  coupon_code TEXT UNIQUE,
  coupon_created_at TEXT,
  email TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  email_sent_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX donations_wall ON donations (status, hidden, created_at);
