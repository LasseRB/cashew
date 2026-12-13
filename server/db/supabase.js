// Supabase's Postgres as the backend's database, reached with node-postgres (pg).
// Only the backend connects, with the database's own connection string: the publishable
// key is not used, and the tables have row level security on with no policies, so
// Supabase's public API cannot read them (migration 0002).
//
// SUPABASE_DB_URL  Supabase → Connect → "Transaction pooler" connection string, with the
//                  database password filled in (port 6543, suited to serverless functions)
// SUPABASE_DB_CA   optional: another certificate to trust instead of Supabase's root
//                  certificate in supabase-ca.js (PEM or base64), should Supabase change it
// The connection is always encrypted and the server's certificate always checked.
import pg from 'pg'
import { postgresDriver } from './postgres.js'
import { SUPABASE_ROOT_CA } from './supabase-ca.js'

export function supabaseDatabase({ url, ca = '' } = {}) {
  if (!url) return null
  const cert = !ca ? SUPABASE_ROOT_CA : ca.includes('BEGIN CERTIFICATE') ? ca : Buffer.from(ca, 'base64').toString('utf8')
  const connectionString = withoutSslMode(url) // pg lets ?sslmode= override the ssl settings below
  const pool = new pg.Pool({
    connectionString,
    ssl: { ca: cert, rejectUnauthorized: true },
    max: 1, // one per function instance; the pooler shares connections between them
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  })
  const driver = postgresDriver(pool)
  driver.close = () => pool.end()
  return driver
}

function withoutSslMode(url) {
  const parsed = new URL(url)
  parsed.searchParams.delete('sslmode')
  return parsed.toString()
}
