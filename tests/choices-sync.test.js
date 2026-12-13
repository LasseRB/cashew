// Two devices of the same person, sharing one (in-memory) server.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reactive, nextTick } from 'vue'
import { person } from '../server/auth/index.js'
import { createApp } from '../server/core.js'
import { memoryStore } from '../server/stores.js'
import { useChoicesSync } from '../src/composables/useChoicesSync.js'

const APP = 'https://cashew.example'
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }

function server() {
  const handle = createApp({
    client: null, store: memoryStore(), appUrl: APP, redirectUrl: `${APP}/api/callback`,
    auth: { name: 'fake', signIn: true, userOf: async () => person({ id: 'ann' }) },
  })
  let posts = 0
  const fetch = async (path, { method = 'GET', body = '' } = {}) => {
    if (method === 'POST') posts++
    const out = await handle({ method, path, query: new URLSearchParams(), ip: '', body: body ?? '', headers: { origin: APP, 'content-type': 'application/json' } })
    return { ok: out.status < 400, status: out.status, json: async () => JSON.parse(out.body) }
  }
  return { fetch, posts: () => posts }
}

const device = (overrides = {}) =>
  reactive({
    categories: ['Groceries', 'Fun'], showFor: {}, edits: {}, names: {}, notes: {},
    colors: { accounts: {}, categories: {}, custom: [] }, dismissed: [], saved: [], goals: {}, statsLayout: null,
    ...overrides,
  })

test('sorting on one device shows on the other', async () => {
  const s = server()
  globalThis.fetch = s.fetch

  // The computer has choices from before syncing existed; they are sent up.
  const computer = device({ categories: ['Groceries', 'Fun', 'Pets'], edits: { p1: 'Pets' }, notes: { p1: 'Cat food' } })
  const a = useChoicesSync(computer, { hadLocal: true })
  await a.ready

  // The phone had saved choices too (a payment sorted there), which are merged in.
  let refreshed = 0
  const phone = device({ edits: { p2: 'Fun' } })
  const b = useChoicesSync(phone, { hadLocal: true, onRemote: () => refreshed++ })
  await b.ready
  assert.deepEqual(phone.edits, { p1: 'Pets', p2: 'Fun' })
  assert.deepEqual(phone.categories, ['Groceries', 'Fun', 'Pets'])
  assert.equal(phone.notes.p1, 'Cat food')
  assert.equal(refreshed, 1)

  // A change on the phone reaches the computer when it is opened again.
  phone.edits.p1 = 'Groceries'
  delete phone.notes.p1
  await nextTick()
  await b.flush()
  await a.reload()
  assert.deepEqual(computer.edits, { p1: 'Groceries', p2: 'Fun' })
  assert.equal(computer.notes.p1, undefined)

  a.stop()
  b.stop()
})

test('a new device with only starting choices sends nothing and changes nothing', async () => {
  const s = server()
  globalThis.fetch = s.fetch
  const fresh = device()
  const sync = useChoicesSync(fresh, { hadLocal: false })
  await sync.ready
  assert.equal(s.posts(), 0)
  assert.deepEqual(fresh.categories, ['Groceries', 'Fun'])
  sync.stop()
})

test('a change made while the server is being read is not lost', async () => {
  const s = server()
  globalThis.fetch = s.fetch
  const one = device({ edits: { p1: 'Fun' } })
  const sync = useChoicesSync(one, { hadLocal: true })
  await sync.ready
  one.edits.p2 = 'Groceries' // not sent yet
  await nextTick()
  await sync.reload() // sends it first, then loads
  assert.deepEqual(one.edits, { p1: 'Fun', p2: 'Groceries' })
  sync.stop()
})
