CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  discord_id TEXT NOT NULL,
  status TEXT NOT NULL,
  paid_until TEXT,
  has_role INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT,
  welcomed_at TEXT,
  alerted_at TEXT,
  checked_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX subscriptions_discord ON subscriptions (discord_id);
CREATE INDEX subscriptions_checked ON subscriptions (checked_at);
