-- The backend's saved state (bank connection, data cache, history, sign-in links),
-- one JSON value per key. Kept to SQL that Postgres and SQLite both accept.
CREATE TABLE IF NOT EXISTS store_entries (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
