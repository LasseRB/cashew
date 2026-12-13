// Driver for Netlify Database (managed Postgres). On Netlify, and under `netlify dev`,
// the connection string comes from the site itself (NETLIFY_DB_URL); nothing to set.
// Returns null when there is no database, so the caller can fall back to Blobs.
import { getDatabase } from '@netlify/database'
import { numberedParams } from './index.js'

export function netlifyDatabase() {
  let pool
  try {
    pool = getDatabase().pool
  } catch (error) {
    if (error?.name === 'MissingDatabaseConnectionError') return null
    throw error
  }
  return {
    async query(text, params = []) {
      const result = await pool.query(numberedParams(text), params)
      return result.rows
    },
  }
}
