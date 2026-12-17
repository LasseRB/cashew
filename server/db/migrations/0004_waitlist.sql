-- The waitlist on the landing page: one row per email (server/waitlist.js).
CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  signed_up_at TEXT NOT NULL
);
-- Shut out Supabase's public API, as for store_entries (0002). Postgres only.
ALTER TABLE waitlist ENABLE ROW LEVEL SECURITY;
