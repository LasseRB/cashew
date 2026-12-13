// Driver for Postgres, through any connection pool with pg's `query(text, params)`
// (node-postgres, Neon's serverless Pool, or Netlify Database's `getDatabase().pool`).
// The pool is passed in, so this file needs no database package of its own.
import { numberedParams } from './index.js'

export function postgresDriver(pool) {
  return {
    async query(text, params = []) {
      const result = await pool.query(numberedParams(text), params)
      return result.rows
    },
  }
}
