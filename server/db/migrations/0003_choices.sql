-- Your choices in the app (how payments are sorted, notes, names, colours, goals …),
-- one row each, so every device sees them and a change touches only its own row.
-- `value` is JSON text (see src/lib/choiceEntries.js).
CREATE TABLE IF NOT EXISTS choices (
  account TEXT NOT NULL,
  field TEXT NOT NULL,
  item TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account, field, item)
);
-- Shut out Supabase's public API, as for store_entries (0002). Postgres only.
ALTER TABLE choices ENABLE ROW LEVEL SECURITY;
