-- Only the backend may read or change store_entries. On Supabase every table in the public
-- schema is also reachable through its public API with the publishable key; row level
-- security with no policies shuts that out, while the backend (the table's owner) is not
-- affected. Postgres only.
ALTER TABLE store_entries ENABLE ROW LEVEL SECURITY;
