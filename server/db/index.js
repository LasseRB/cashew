// The backend's SQL layer. Routes never talk to a database directly: they get a store
// with get/set/del (see server/stores.js), and sqlStore below builds that store on any
// SQL database through a small driver.
//
// A driver is an object with one method:
//   query(text, params) → Promise<array of row objects>
// `text` uses `?` for each parameter, in order. A driver for a database that numbers
// its parameters (Postgres: $1, $2 …) converts them with numberedParams below.
// Drivers live next to this file: postgres.js for Postgres, Netlify Database included.
// To switch to another SQL database, write a driver for it and pass it to sqlStore.
//
// The SQL here sticks to what Postgres and SQLite both accept, including the
// `ON CONFLICT … DO UPDATE` upsert. MySQL would need its own upsert statement.
//
// The tables come from the migrations in ./migrations. Run them with migrate() from
// migrate.js, or let Netlify apply them on deploy by moving them to
// netlify/database/migrations (see README, "The database").

const TABLE = 'store_entries'

export function sqlStore(db) {
  return {
    async get(key) {
      const rows = await db.query(`SELECT data FROM ${TABLE} WHERE id = ?`, [key])
      return rows.length ? JSON.parse(rows[0].data) : null
    },
    async set(key, value) {
      await db.query(
        `INSERT INTO ${TABLE} (id, data, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
        [key, JSON.stringify(value), new Date().toISOString()],
      )
    },
    async del(key) {
      await db.query(`DELETE FROM ${TABLE} WHERE id = ?`, [key])
    },
  }
}

// Reads from `older` what `primary` does not have yet, and copies it over, so data
// saved before a move (for example in Netlify Blobs) is not lost. Deleting removes
// the key from both, or the old copy would come back on the next read.
export function withFallback(primary, older) {
  return {
    async get(key) {
      const value = await primary.get(key)
      if (value !== null) return value
      const old = await older.get(key)
      if (old !== null) await primary.set(key, old)
      return old
    },
    set: (key, value) => primary.set(key, value),
    async del(key) {
      await primary.del(key)
      await older.del(key)
    },
  }
}

// `?` → `$1`, `$2` … Only for the fixed SQL in this folder: it does not skip a `?`
// inside a quoted string.
export function numberedParams(text) {
  let n = 0
  return text.replace(/\?/g, () => `$${++n}`)
}
