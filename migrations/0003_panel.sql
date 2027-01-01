CREATE TABLE accounts (
  discord_id TEXT PRIMARY KEY,
  display_name TEXT,
  email TEXT,
  voxel_user_id INTEGER,
  voxel_username TEXT
);

-- One row per confirmed charge. A row without a plugin is an access still to be used.
CREATE TABLE payments (
  subscription_id TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  discord_id TEXT NOT NULL,
  resource_id INTEGER,
  -- The voxel.shop account the unlock is for, kept even if another one is linked later.
  voxel_user_id INTEGER,
  -- Set while one request is delivering it, so no other one works on it at the same time.
  claimed_at TEXT,
  unlocked_at TEXT,
  voided_at TEXT,
  emailed_at TEXT,
  PRIMARY KEY (subscription_id, paid_at),
  UNIQUE (discord_id, resource_id)
);
