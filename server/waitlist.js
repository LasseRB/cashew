// The waitlist on the landing page (public/landing/). With a SQL database each sign-up is
// a row in the `waitlist` table (migration 0004); without one, the whole list is kept under
// one key of the backend's store (files locally, Netlify Blobs). Both have the same shape:
//   add(email)  → true when the email is new, false when it was already on the list

// The email as it is kept (trimmed, lower case), or null when it does not look like one.
export function cleanEmail(value) {
  const email = String(value ?? '').trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

export function storeWaitlist(store, key = 'waitlist') {
  return {
    async add(email) {
      const list = (await store.get(key)) ?? {}
      if (list[email]) return false
      list[email] = { signedUpAt: new Date().toISOString() }
      await store.set(key, list)
      return true
    },
  }
}

// `db` is a SQL driver (server/db/index.js). RETURNING gives a row only when one was added.
export function sqlWaitlist(db) {
  return {
    async add(email) {
      const rows = await db.query(
        'INSERT INTO waitlist (email, signed_up_at) VALUES (?, ?) ON CONFLICT (email) DO NOTHING RETURNING email',
        [email, new Date().toISOString()],
      )
      return rows.length > 0
    },
  }
}
