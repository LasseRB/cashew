-- Notes left on the app (server/feedback.js): one row per note. The note itself is JSON in
-- `data`; account, created_at and status are copied out to make the table easy to read.
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  data TEXT NOT NULL
);
-- Shut out Supabase's public API, as for store_entries (0002). Postgres only.
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
