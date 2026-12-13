// Where each person's choices in the app are kept (see src/lib/choiceEntries.js): one
// row per choice in a SQL database, or, without one, all of a person's choices under one
// key of the backend's store (files locally, Netlify Blobs). Both have the same shape:
//   list(account)            → [{ field, item, value }]
//   apply(account, changes)  saves each change; a change with value null deletes it
import { entryKey, splitKey } from '../src/lib/choiceEntries.js'

export function storeChoices(store, keyFor) {
  const key = (account) => keyFor(account, 'choices')
  return {
    async list(account) {
      const all = (await store.get(key(account))) ?? {}
      return Object.entries(all).map(([k, value]) => ({ ...splitKey(k), value }))
    },
    async apply(account, changes) {
      const all = (await store.get(key(account))) ?? {}
      for (const { field, item, value } of changes) {
        if (value === null) delete all[entryKey(field, item)]
        else all[entryKey(field, item)] = value
      }
      await store.set(key(account), all)
    },
  }
}

// `db` is a SQL driver (server/db/index.js). Rows go in 100 at a time.
export function sqlChoices(db) {
  return {
    async list(account) {
      return db.query('SELECT field, item, value FROM choices WHERE account = ?', [account])
    },
    async apply(account, changes) {
      const now = new Date().toISOString()
      const saves = changes.filter((c) => c.value !== null)
      const deletes = changes.filter((c) => c.value === null)
      for (let i = 0; i < saves.length; i += 100) {
        const rows = saves.slice(i, i + 100)
        await db.query(
          `INSERT INTO choices (account, field, item, value, updated_at) VALUES ${rows.map(() => '(?, ?, ?, ?, ?)').join(', ')}
           ON CONFLICT (account, field, item) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          rows.flatMap((c) => [account, c.field, c.item, c.value, now]),
        )
      }
      for (let i = 0; i < deletes.length; i += 100) {
        const rows = deletes.slice(i, i + 100)
        await db.query(
          `DELETE FROM choices WHERE account = ? AND (${rows.map(() => '(field = ? AND item = ?)').join(' OR ')})`,
          [account, ...rows.flatMap((c) => [c.field, c.item])],
        )
      }
    },
  }
}
