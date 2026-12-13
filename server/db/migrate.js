// Applies the migrations in netlify/database/migrations to a database that Netlify does
// not manage (Netlify applies them itself on deploy). Each file runs once, in name order,
// and is noted in schema_migrations. Lines starting with `--` are dropped, and the
// rest is split into statements at a `;` that ends a line.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const MIGRATIONS = fileURLToPath(new URL('../../netlify/database/migrations/', import.meta.url))

export async function migrate(db, dir = MIGRATIONS) {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).map((row) => row.name))
  const applied = []
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.sql')).sort()) {
    if (done.has(name)) continue
    const statements = readFileSync(`${dir}/${name}`, 'utf8').replace(/^\s*--.*$/gm, '').split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)
    for (const statement of statements) await db.query(statement)
    await db.query('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)', [name, new Date().toISOString()])
    applied.push(name)
  }
  return applied
}
