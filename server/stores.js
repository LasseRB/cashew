// Where the backend keeps its state: the bank connection, a short-lived copy of
// the data, login attempts in progress and failed sign-ins. Locally that is JSON
// files in the git-ignored config/ folder; on Netlify it is Netlify Database through the
// SQL layer in server/db/, with Netlify Blobs (blobStore) as the older store it replaced.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const safe = (key) => key.replace(/[^a-z0-9_-]/gi, '_')

export function fileStore(dir) {
  const path = (key) => join(dir, `${safe(key)}.json`)
  return {
    async get(key) {
      try {
        return JSON.parse(readFileSync(path(key), 'utf8'))
      } catch {
        return null
      }
    },
    async set(key, value) {
      writeFileSync(path(key), JSON.stringify(value, null, 2), { mode: 0o600 })
    },
    async del(key) {
      rmSync(path(key), { force: true })
    },
  }
}

export function memoryStore() {
  const data = new Map()
  return {
    data,
    get: async (key) => (data.has(key) ? structuredClone(data.get(key)) : null),
    set: async (key, value) => void data.set(key, structuredClone(value)),
    del: async (key) => void data.delete(key),
  }
}

// `blobs` is a store from @netlify/blobs: getStore('cashew', { consistency: 'strong' }).
export function blobStore(blobs) {
  return {
    get: (key) => blobs.get(safe(key), { type: 'json' }),
    set: (key, value) => blobs.setJSON(safe(key), value),
    del: (key) => blobs.delete(safe(key)),
  }
}
