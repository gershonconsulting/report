-- Report by Gershon.AI — D1 schema (database report-db). Safe to re-run.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL DEFAULT '',
  pass_hash     TEXT,                         -- pbkdf2$<iterations>$<salt b64>$<hash b64>; NULL until the person sets it
  is_admin      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

-- Session tokens are stored hashed (SHA-256), never in clear.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One-time "set your password" links (hashed), valid 1 hour.
CREATE TABLE IF NOT EXISTS password_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

CREATE TABLE IF NOT EXISTS login_failures (
  email TEXT NOT NULL,
  at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS login_failures_email ON login_failures(email, at);

-- Key/value settings. ai_key is AES-GCM encrypted (key derived from the REPORT_CRON_SECRET secret).
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT NOT NULL DEFAULT ''
);

-- Which platform reports a client needs (overrides the defaults in functions/_lib/clients.js).
CREATE TABLE IF NOT EXISTS client_platforms (
  client_no  INTEGER PRIMARY KEY,
  platforms  TEXT NOT NULL,                   -- comma list: social,radar,linalysis,nexashare,pulse,talkingpoints,manual
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per client, month and platform report received.
CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  client_no   INTEGER NOT NULL,
  month       TEXT NOT NULL,                  -- YYYY-MM
  platform    TEXT NOT NULL,
  url         TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual', -- manual | platform
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  added_by    TEXT NOT NULL DEFAULT '',
  UNIQUE (client_no, month, platform)
);
CREATE INDEX IF NOT EXISTS reports_month ON reports(month);

-- Seed: the two Gershon admins (no password yet: each sets it through the emailed link).
INSERT OR IGNORE INTO users (email, name, is_admin) VALUES ('olivier@gershonconsulting.com', 'Olivier Attia', 1);
INSERT OR IGNORE INTO users (email, name, is_admin) VALUES ('oattia@gmail.com', 'Olivier Attia', 1);
