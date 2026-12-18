// Notes left on the app itself (Settings → App settings → "Notes on the app"): someone
// points at a spot on a page and writes what should change, a little like comments in
// Vercel's toolbar. The people who run cashew (`owners` in core.js) see everyone's notes and
// get one email a day when there are new ones (feedbackDigest below); everyone else sees
// only their own.
//
// With a SQL database each note is a row in the `feedback` table (migration 0005); without
// one, all notes are kept under one key of the backend's store (files locally, Netlify
// Blobs). Both have the same shape:
//   list()               → every note, oldest first
//   add(note)
//   update(id, changes)  → the changed note, or null when there is none
//   remove(id)
//
// A note: { id, account, author: { name, email }, text, page, anchor, target, viewport,
//           createdAt, status: 'open' | 'done', doneAt }
// page, anchor, target and viewport say where it was left; see cleanNote and src/lib/annotate.js.

export const NOTE_TEXT_MAX = 2000
const MODES = ['latest', 'payments', 'stats', 'bills', 'saved', 'budget']

const short = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const fraction = (value) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)
const size = (value) => (Number.isFinite(value) ? Math.min(100_000, Math.max(0, Math.round(value))) : 0)

// The parts of a new note that come from the app, checked and cut to size.
// Returns { note } or { error }.
export function cleanNote(input) {
  const text = short(input?.text, NOTE_TEXT_MAX)
  if (!text) return { error: 'Write something first.' }
  const page = input.page ?? {}
  const anchor = input.anchor ?? {}
  return {
    note: {
      text,
      page: {
        mode: MODES.includes(page.mode) ? page.mode : 'latest',
        part: short(page.part, 40) || null, // Bills or Subscriptions on the bills tab
        account: short(page.account, 80) || null,
        label: short(page.label, 120) || null, // "Bills, All accounts"
      },
      anchor: {
        selector: short(anchor.selector, 600) || null, // the element pointed at
        dx: fraction(anchor.dx), // where in it, 0 to 1 across and down
        dy: fraction(anchor.dy),
        x: fraction(anchor.x), // if it is gone: across the window, 0 to 1
        y: size(anchor.y), // and down the page, in pixels
      },
      target: short(input.target, 160) || null, // the text of what was pointed at
      viewport: { w: size(input.viewport?.w), h: size(input.viewport?.h) },
    },
  }
}

export function storeFeedback(store, key = 'feedback') {
  const all = async () => (await store.get(key)) ?? []
  return {
    list: all,
    async add(note) {
      await store.set(key, [...(await all()), note])
    },
    async update(id, changes) {
      const notes = await all()
      const i = notes.findIndex((n) => n.id === id)
      if (i < 0) return null
      notes[i] = { ...notes[i], ...changes }
      await store.set(key, notes)
      return notes[i]
    },
    async remove(id) {
      await store.set(key, (await all()).filter((n) => n.id !== id))
    },
  }
}

// `db` is a SQL driver (server/db/index.js). The note itself is JSON in `data`; the columns
// beside it are for looking at the table in Supabase.
export function sqlFeedback(db) {
  const row = (n) => [n.id, n.account, n.createdAt, n.status, JSON.stringify(n)]
  return {
    async list() {
      const rows = await db.query('SELECT data FROM feedback ORDER BY created_at, id')
      return rows.map((r) => JSON.parse(r.data))
    },
    async add(note) {
      await db.query('INSERT INTO feedback (id, account, created_at, status, data) VALUES (?, ?, ?, ?, ?)', row(note))
    },
    async update(id, changes) {
      const rows = await db.query('SELECT data FROM feedback WHERE id = ?', [id])
      if (!rows.length) return null
      const note = { ...JSON.parse(rows[0].data), ...changes }
      await db.query('UPDATE feedback SET status = ?, data = ? WHERE id = ?', [note.status, JSON.stringify(note), id])
      return note
    },
    async remove(id) {
      await db.query('DELETE FROM feedback WHERE id = ?', [id])
    },
  }
}

// The daily email to whoever runs cashew: the notes left since the last one, if any.
// `owners` are their emails: their own notes are left out. The time of the newest note
// sent is kept under `key` in `store`, so a note is never sent twice; when the email fails,
// it is tried again the next day. The first time, it looks back one day.
// Returns how many notes were in the email.
export async function feedbackDigest({ feedback, store, notify, owners = [], appUrl, timeZone = 'Europe/Copenhagen', now = new Date(), key = 'feedback-digest' }) {
  const last = (await store.get(key))?.sentUntil ?? new Date(now.getTime() - 86_400_000).toISOString()
  const mine = new Set(owners.map((e) => e.toLowerCase()))
  const fresh = (await feedback.list()).filter(
    (n) => n.createdAt > last && n.status === 'open' && !mine.has(String(n.author?.email ?? '').toLowerCase()),
  )
  if (!fresh.length) return 0
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const people = [...new Set(fresh.map((n) => n.author?.name || n.author?.email || 'Someone'))]
  const lines = fresh.map((n) =>
    [
      `${n.author?.name || n.author?.email || 'Someone'}, ${when(n.createdAt)}, on ${n.page?.label || n.page?.mode || 'the app'}`,
      n.target ? `At: "${n.target}"` : null,
      n.text,
      `Open it: ${appUrl}/login?note=${n.id}`,
    ].filter(Boolean).join('\n'),
  )
  await notify.send({
    subject: `${fresh.length} new ${fresh.length === 1 ? 'note' : 'notes'} on cashew from ${people.join(' and ')}`,
    text: `${lines.join('\n\n')}\n\nAll notes are in the app, behind the Notes button in the bottom right corner.`,
  })
  const newest = fresh.reduce((a, n) => (n.createdAt > a ? n.createdAt : a), last)
  await store.set(key, { sentUntil: newest, sentAt: now.toISOString() })
  return fresh.length
}
