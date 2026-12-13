// `npm run db:migrate`: creates or updates the tables in the Supabase database named by
// SUPABASE_DB_URL (read from .env.local). Run it once before setting SUPABASE_DB_URL in
// Netlify, and again whenever a new file appears in server/db/migrations.
import { migrate } from './migrate.js'
import { supabaseDatabase } from './supabase.js'

const db = supabaseDatabase({ url: process.env.SUPABASE_DB_URL, ca: process.env.SUPABASE_DB_CA })
if (!db) {
  console.error('SUPABASE_DB_URL is not set. Add it to .env.local (see server/db/supabase.js).')
  process.exit(1)
}
try {
  const applied = await migrate(db)
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'The database is up to date.')
} catch (error) {
  console.error(`Could not update the database: ${error.message}`)
  process.exitCode = 1
} finally {
  await db.close()
}
