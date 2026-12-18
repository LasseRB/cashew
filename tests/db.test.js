import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { numberedParams, sqlStore, withFallback } from '../server/db/index.js'
import { MIGRATIONS, migrate } from '../server/db/migrate.js'
import { postgresDriver } from '../server/db/postgres.js'
import { supabaseDatabase } from '../server/db/supabase.js'
import { memoryStore } from '../server/stores.js'
import { sqlWaitlist } from '../server/waitlist.js'

// Stands in for a database: understands just the statements the SQL layer sends,
// so it also catches a statement that changed shape.
function fakeDb() {
  const tables = { store_entries: new Map(), schema_migrations: new Map(), waitlist: new Map() }
  const sent = []
  const db = {
    sent,
    tables,
    async query(text, params = []) {
      const sql = text.replace(/\s+/g, ' ').trim()
      sent.push(sql)
      if (/^CREATE TABLE IF NOT EXISTS (\w+)/.test(sql)) return []
      if (/^ALTER TABLE \w+ ENABLE ROW LEVEL SECURITY$/.test(sql)) return []
      if (sql === 'SELECT data FROM store_entries WHERE id = ?') {
        const row = tables.store_entries.get(params[0])
        return row ? [{ data: row.data }] : []
      }
      if (sql.startsWith('INSERT INTO store_entries (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE')) {
        tables.store_entries.set(params[0], { data: params[1], updated_at: params[2] })
        return []
      }
      if (sql === 'DELETE FROM store_entries WHERE id = ?') {
        tables.store_entries.delete(params[0])
        return []
      }
      if (sql === 'INSERT INTO waitlist (email, signed_up_at) VALUES (?, ?) ON CONFLICT (email) DO NOTHING RETURNING email') {
        if (tables.waitlist.has(params[0])) return []
        tables.waitlist.set(params[0], params[1])
        return [{ email: params[0] }]
      }
      if (sql === 'SELECT name FROM schema_migrations') return [...tables.schema_migrations.keys()].map((name) => ({ name }))
      if (sql === 'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)') {
        tables.schema_migrations.set(params[0], params[1])
        return []
      }
      throw new Error(`fake database does not know: ${sql}`)
    },
  }
  return db
}

test('sqlStore saves, reads and deletes JSON values', async () => {
  const store = sqlStore(fakeDb())
  assert.equal(await store.get('session'), null)
  await store.set('session', { sessionId: 's1', accounts: [{ uid: 'u1' }] })
  assert.deepEqual(await store.get('session'), { sessionId: 's1', accounts: [{ uid: 'u1' }] })
  await store.set('session', { sessionId: 's2' }) // a second save replaces the first
  assert.deepEqual(await store.get('session'), { sessionId: 's2' })
  await store.del('session')
  assert.equal(await store.get('session'), null)
})

test('withFallback copies old data over once and deletes it everywhere', async () => {
  const db = fakeDb()
  const old = memoryStore()
  await old.set('uid-1-history', { accounts: { a: [1, 2] } })
  const store = withFallback(sqlStore(db), old)

  assert.deepEqual(await store.get('uid-1-history'), { accounts: { a: [1, 2] } })
  assert.ok(db.tables.store_entries.has('uid-1-history')) // now in the database
  assert.equal(await store.get('nothing'), null)

  await store.set('uid-1-history', { accounts: {} }) // new saves go to the database only
  assert.deepEqual(await old.get('uid-1-history'), { accounts: { a: [1, 2] } })
  assert.deepEqual(await store.get('uid-1-history'), { accounts: {} })

  await store.del('uid-1-history') // the old copy must not come back
  assert.equal(await store.get('uid-1-history'), null)
  assert.equal(await old.get('uid-1-history'), null)
})

test('numberedParams turns ? into $1, $2 … for Postgres', () => {
  assert.equal(numberedParams('INSERT INTO t (a, b) VALUES (?, ?)'), 'INSERT INTO t (a, b) VALUES ($1, $2)')
  assert.equal(numberedParams('SELECT 1'), 'SELECT 1')
})

test('migrate runs each migration once, in name order', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cashew-migrations-'))
  writeFileSync(join(dir, '0002_b.sql'), 'CREATE TABLE IF NOT EXISTS b (id TEXT);\n')
  writeFileSync(join(dir, '0001_a.sql'), 'CREATE TABLE IF NOT EXISTS a (id TEXT);\nCREATE TABLE IF NOT EXISTS a2 (id TEXT);\n')
  const db = fakeDb()
  assert.deepEqual(await migrate(db, dir), ['0001_a.sql', '0002_b.sql'])
  assert.ok(db.sent.includes('CREATE TABLE IF NOT EXISTS a2 (id TEXT)'))
  assert.deepEqual(await migrate(db, dir), [])
})

test('the real migrations create the table sqlStore uses', async () => {
  const db = fakeDb()
  assert.deepEqual(await migrate(db, MIGRATIONS), ['0001_store-entries.sql', '0002_lock-store-entries.sql', '0003_choices.sql', '0004_waitlist.sql', '0005_feedback.sql'])
  assert.ok(db.sent.some((sql) => sql.startsWith('CREATE TABLE IF NOT EXISTS store_entries (')))
  assert.ok(db.sent.includes('ALTER TABLE store_entries ENABLE ROW LEVEL SECURITY')) // Supabase's public API is shut out
  assert.ok(db.sent.includes('ALTER TABLE choices ENABLE ROW LEVEL SECURITY'))
  assert.ok(db.sent.some((sql) => sql.startsWith('CREATE TABLE IF NOT EXISTS waitlist (')))
  assert.ok(db.sent.includes('ALTER TABLE waitlist ENABLE ROW LEVEL SECURITY'))
})

test('sqlWaitlist adds each email once', async () => {
  const db = fakeDb()
  const list = sqlWaitlist(db)
  assert.equal(await list.add('a@example.dk'), true)
  assert.equal(await list.add('a@example.dk'), false)
  assert.equal(db.tables.waitlist.size, 1)
})

test('postgresDriver numbers the parameters and returns the rows', async () => {
  const seen = []
  const pool = { query: async (text, params) => (seen.push([text, params]), { rows: [{ data: '{"a":1}' }] }) }
  const store = sqlStore(postgresDriver(pool))
  assert.deepEqual(await store.get('k'), { a: 1 })
  assert.deepEqual(seen[0], ['SELECT data FROM store_entries WHERE id = $1', ['k']])
})

test('supabaseDatabase is off without a connection string', async () => {
  assert.equal(supabaseDatabase({ url: '' }), null)
  const db = supabaseDatabase({ url: 'postgresql://user:secret@db.example.test:6543/postgres?sslmode=require' })
  assert.equal(typeof db.query, 'function') // no connection is made until the first query
  await db.close()
})
