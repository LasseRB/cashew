import assert from 'node:assert/strict'
import { test } from 'node:test'
import { noSignIn } from '../server/auth/index.js'
import { createApp } from '../server/core.js'
import { cleanNote, feedbackDigest, sqlFeedback, storeFeedback } from '../server/feedback.js'
import { memoryStore } from '../server/stores.js'

const APP = 'https://cashew.example'
const PEOPLE = {
  lasse: { id: 'p1', email: 'Owner@example.dk', name: 'Lasse B', firstName: 'Lasse' },
  mette: { id: 'p2', email: 'mette@example.dk', name: 'Mette' },
}
const fakeAuth = { name: 'fake', signIn: true, userOf: async (req) => PEOPLE[req.headers['x-test-person']] ?? null }

function setup(extra = {}) {
  const store = memoryStore()
  const handle = createApp({ client: null, store, appUrl: APP, redirectUrl: `${APP}/api/callback`, auth: fakeAuth, owners: ['owner@example.dk'], ...extra })
  const call = async (method, path, { body, as } = {}) => {
    const url = new URL(path, APP)
    const res = await handle({
      method, path: url.pathname, query: url.searchParams, body: body ? JSON.stringify(body) : '', ip: '1.2.3.4',
      headers: { origin: APP, 'content-type': 'application/json', ...(as ? { 'x-test-person': as } : {}) },
    })
    return { status: res.status, body: JSON.parse(res.body) }
  }
  return { store, call }
}
const where = { page: { mode: 'bills', part: 'bills', label: 'Bills' }, anchor: { selector: 'main > h2', dx: 0.5, dy: 0.2, x: 0.4, y: 300 }, target: 'Coming up' }

test('cleanNote needs text and cuts everything to size', () => {
  assert.deepEqual(cleanNote({ text: '   ' }), { error: 'Write something first.' })
  const { note } = cleanNote({ text: ` ${'a'.repeat(3000)} `, page: { mode: 'hacked', label: 7 }, anchor: { dx: 4, dy: -1, y: 1e9, x: 'x' } })
  assert.equal(note.text.length, 2000)
  assert.equal(note.page.mode, 'latest')
  assert.equal(note.page.label, null)
  assert.deepEqual(note.anchor, { selector: null, dx: 1, dy: 0, x: 0, y: 100_000 })
})

test('notes: anyone signed in leaves them, owners see and handle all of them', async () => {
  const { call } = setup()
  assert.equal((await call('GET', '/api/feedback')).status, 401)

  const left = await call('POST', '/api/feedback', { as: 'mette', body: { text: 'Bigger amounts here, please', ...where } })
  assert.equal(left.status, 200)
  const note = left.body.note
  assert.equal(note.author.name, 'Mette')
  assert.equal(note.status, 'open')
  assert.equal(note.page.label, 'Bills')
  await call('POST', '/api/feedback', { as: 'lasse', body: { text: 'My own note', ...where } })

  // Mette sees only her own; the owner (matched by email, any case) sees both.
  const hers = (await call('GET', '/api/feedback', { as: 'mette' })).body
  assert.equal(hers.owner, false)
  assert.deepEqual(hers.notes.map((n) => n.text), ['Bigger amounts here, please'])
  const his = (await call('GET', '/api/feedback', { as: 'lasse' })).body
  assert.equal(his.owner, true)
  assert.equal(his.notes.length, 2)
  assert.equal(his.notes[1].author.name, 'Lasse')

  // Only the author or an owner may change a note.
  const lasseNote = his.notes[1].id
  assert.equal((await call('POST', '/api/feedback/status', { as: 'mette', body: { id: lasseNote, status: 'done' } })).status, 403)
  const done = await call('POST', '/api/feedback/status', { as: 'lasse', body: { id: note.id, status: 'done' } })
  assert.equal(done.body.note.status, 'done')
  assert.ok(done.body.note.doneAt)
  assert.equal((await call('POST', '/api/feedback/status', { as: 'lasse', body: { id: note.id, status: 'gone' } })).status, 400)
  assert.equal((await call('POST', '/api/feedback/delete', { as: 'mette', body: { id: note.id } })).status, 200)
  assert.equal((await call('POST', '/api/feedback/delete', { as: 'mette', body: { id: note.id } })).status, 404)
  assert.equal((await call('GET', '/api/feedback', { as: 'lasse' })).body.notes.length, 1)
})

test('notes work without a bank key, and locally the one person is an owner', async () => {
  const { call } = setup({ auth: noSignIn(), owners: [] })
  await call('POST', '/api/feedback', { body: { text: 'Hi', ...where } })
  const out = (await call('GET', '/api/feedback')).body
  assert.equal(out.owner, true)
  assert.equal(out.notes.length, 1)
})

test('feedbackDigest emails new notes from others once, and nothing when there are none', async () => {
  const store = memoryStore()
  const feedback = storeFeedback(store)
  const sent = []
  const notify = { send: async (email) => sent.push(email) }
  const now = new Date('2026-12-18T07:00:00Z')
  const note = (id, createdAt, email, extra = {}) => ({ id, createdAt, status: 'open', author: { name: email.split('@')[0], email }, page: { label: 'Bills' }, text: `Note ${id}`, ...extra })
  await feedback.add(note('old', '2026-12-16T10:00:00Z', 'mette@example.dk')) // more than a day ago
  await feedback.add(note('a', '2026-12-17T21:00:00Z', 'mette@example.dk', { target: 'Coming up' }))
  await feedback.add(note('mine', '2026-12-17T22:00:00Z', 'owner@example.dk'))
  await feedback.add(note('done', '2026-12-17T22:30:00Z', 'mette@example.dk', { status: 'done' }))
  const args = { feedback, store, notify, owners: ['OWNER@example.dk'], appUrl: APP, now }

  assert.equal(await feedbackDigest(args), 1)
  assert.equal(sent[0].subject, '1 new note on cashew from mette')
  assert.match(sent[0].text, /At: "Coming up"\nNote a\nOpen it: https:\/\/cashew.example\/login\?note=a/)
  assert.match(sent[0].text, /on Bills/)

  assert.equal(await feedbackDigest({ ...args, now: new Date('2026-12-19T07:00:00Z') }), 0) // nothing new
  await feedback.add(note('b', '2026-12-19T09:00:00Z', 'mette@example.dk'))
  await feedback.add(note('c', '2026-12-19T10:00:00Z', 'mette@example.dk'))
  assert.equal(await feedbackDigest({ ...args, now: new Date('2026-12-20T07:00:00Z') }), 2)
  assert.equal(sent[1].subject, '2 new notes on cashew from mette')
  assert.equal(sent.length, 2)
})

test('feedbackDigest tries again the next day when the email fails', async () => {
  const store = memoryStore()
  const feedback = storeFeedback(store)
  await feedback.add({ id: 'a', createdAt: '2026-12-17T21:00:00Z', status: 'open', author: { email: 'm@x.dk' }, text: 'Hi' })
  const failing = { send: async () => { throw new Error('down') } }
  await assert.rejects(feedbackDigest({ feedback, store, notify: failing, appUrl: APP, now: new Date('2026-12-18T07:00:00Z') }))
  const sent = []
  assert.equal(await feedbackDigest({ feedback, store, notify: { send: async (e) => sent.push(e) }, appUrl: APP, now: new Date('2026-12-18T07:00:00Z') }), 1)
})

test('sqlFeedback keeps each note as a row', async () => {
  const rows = new Map()
  const db = {
    async query(text, params) {
      const sql = text.replace(/\s+/g, ' ').trim()
      if (sql === 'SELECT data FROM feedback ORDER BY created_at, id') return [...rows.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(({ data }) => ({ data }))
      if (sql === 'INSERT INTO feedback (id, account, created_at, status, data) VALUES (?, ?, ?, ?, ?)') return (rows.set(params[0], { created_at: params[2], status: params[3], data: params[4] }), [])
      if (sql === 'SELECT data FROM feedback WHERE id = ?') return rows.has(params[0]) ? [{ data: rows.get(params[0]).data }] : []
      if (sql === 'UPDATE feedback SET status = ?, data = ? WHERE id = ?') return (Object.assign(rows.get(params[2]), { status: params[0], data: params[1] }), [])
      if (sql === 'DELETE FROM feedback WHERE id = ?') return (rows.delete(params[0]), [])
      throw new Error(`fake database does not know: ${sql}`)
    },
  }
  const feedback = sqlFeedback(db)
  await feedback.add({ id: 'b', account: '1', createdAt: '2026-12-17T22:00:00Z', status: 'open', text: 'B' })
  await feedback.add({ id: 'a', account: '2', createdAt: '2026-12-17T21:00:00Z', status: 'open', text: 'A' })
  assert.deepEqual((await feedback.list()).map((n) => n.id), ['a', 'b'])
  assert.equal((await feedback.update('a', { status: 'done' })).status, 'done')
  assert.equal(rows.get('a').status, 'done')
  assert.equal(await feedback.update('nope', { status: 'done' }), null)
  await feedback.remove('b')
  assert.deepEqual((await feedback.list()).map((n) => n.text), ['A'])
})

test('replies: the writer and the owners can answer each other on a note', async () => {
  const { call } = setup({ owners: ['owner@example.dk'] })
  const note = (await call('POST', '/api/feedback', { as: 'mette', body: { text: 'Bigger numbers?', ...where } })).body.note
  assert.deepEqual(note.replies, [])

  const asked = await call('POST', '/api/feedback/reply', { as: 'lasse', body: { id: note.id, text: ' Which numbers do you mean? ' } })
  assert.equal(asked.status, 200)
  assert.equal(asked.body.note.replies[0].text, 'Which numbers do you mean?')
  assert.equal(asked.body.note.replies[0].author.name, 'Lasse')
  const answered = await call('POST', '/api/feedback/reply', { as: 'mette', body: { id: note.id, text: 'The balance at the top' } })
  assert.deepEqual(answered.body.note.replies.map((r) => r.author.name), ['Lasse', 'Mette'])
  assert.equal((await call('GET', '/api/feedback', { as: 'mette' })).body.notes[0].replies.length, 2)

  assert.equal((await call('POST', '/api/feedback/reply', { as: 'mette', body: { id: note.id, text: '  ' } })).status, 400)
  assert.equal((await call('POST', '/api/feedback/reply', { as: 'mette', body: { id: 'nope', text: 'Hi' } })).status, 404)
  const own = (await call('POST', '/api/feedback', { as: 'lasse', body: { text: 'Mine', ...where } })).body.note
  assert.equal((await call('POST', '/api/feedback/reply', { as: 'mette', body: { id: own.id, text: 'Hi' } })).status, 403)
})

test('feedbackDigest also emails replies from others, not the owners\' own', async () => {
  const store = memoryStore()
  const feedback = storeFeedback(store)
  const reply = (id, createdAt, email) => ({ id, createdAt, author: { name: email.split('@')[0], email }, text: `Reply ${id}` })
  await feedback.add({
    id: 'n', createdAt: '2026-12-10T10:00:00Z', status: 'open', author: { name: 'mette', email: 'mette@example.dk' }, text: 'Old note',
    replies: [reply('q', '2026-12-17T20:00:00Z', 'owner@example.dk'), reply('a', '2026-12-17T21:00:00Z', 'mette@example.dk')],
  })
  const sent = []
  const args = { feedback, store, notify: { send: async (e) => sent.push(e) }, owners: ['owner@example.dk'], appUrl: APP, now: new Date('2026-12-18T07:00:00Z') }
  assert.equal(await feedbackDigest(args), 1)
  assert.equal(sent[0].subject, '1 reply on cashew from mette')
  assert.match(sent[0].text, /mette replied, .*, to "Old note"\nReply a\nOpen it: https:\/\/cashew.example\/login\?note=n/)
  assert.doesNotMatch(sent[0].text, /Reply q/)
  assert.equal(await feedbackDigest({ ...args, now: new Date('2026-12-19T07:00:00Z') }), 0)
})
