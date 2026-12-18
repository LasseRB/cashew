import assert from 'node:assert/strict'
import { test } from 'node:test'
import { person } from '../server/auth/index.js'
import { sqlChoices } from '../server/choices.js'
import { createApp } from '../server/core.js'
import { memoryStore } from '../server/stores.js'
import { applyEntries, batches, checkChanges, diffEntries, entryKey, mergeEntries, toEntries } from '../src/lib/choiceEntries.js'

const choices = () => ({
  categories: ['Groceries', 'Fun'],
  showFor: { Groceries: 'out', Fun: 'both' },
  edits: { p1: 'Fun' },
  names: {},
  cardDigits: { 'a1|Dankort': '4417' },
  notes: { p2: 'Birthday gift for "Mum"' },
  colors: { accounts: { a1: 'blue' }, categories: { Fun: 'pink' }, custom: ['#112233'] },
  dismissed: ['Netto→Fun'],
  saved: [
    { id: 'p9', savedAt: '2026-12-02T10:00:00Z', name: 'Later' },
    { id: 'p8', savedAt: '2026-12-01T10:00:00Z', name: 'Earlier' },
  ],
  goals: { a1: { name: 'Trip', target: 5000 } },
  bills: { b1: { name: 'Ørsted', amount: 612.5, due: '2026-12-20', account: null, note: '', addedOn: '2026-12-14', paidOn: null, notIds: [] } },
  notBills: ['a1|Cinema'],
  billsHandled: ['a1|Loan|2026-11-20'],
  billsStopped: { 'a1|Spotify': '2026-11-30' },
  pictures: { 'prime video': { logo: 'amazon' } },
  subscriptions: { 'a1|Netflix': 'no', 'a1|Gym': 'yes' },
  billFixes: { 'a1|BS HOFOR A/S|2026-09-04': { amount: 3664.38, due: '2026-11-04' } },
  statsLayout: null,
  budget: { 'plan:2026': { Groceries: 3000 }, groups: [{ id: 'g1', title: 'Food', cats: ['Groceries'] }] },
  budgetSkip: ['p7'],
})

test('choices survive the trip to entries and back', () => {
  const before = choices()
  const entries = toEntries(before)
  assert.equal(entries.get(entryKey('edits', 'p1')), '"Fun"')
  assert.equal(entries.has(entryKey('statsLayout', '')), false) // nothing saved for "no layout"
  const after = { ...choices(), categories: [], edits: {}, notes: {}, saved: [], colors: { accounts: {}, categories: {}, custom: [] } }
  applyEntries(after, entries)
  assert.deepEqual(after, { ...before, saved: [before.saved[1], before.saved[0]] }) // saved in the order they were saved
})

test('only what changed is sent, and removals as null', () => {
  const a = choices()
  const before = toEntries(a)
  a.edits.p3 = 'Groceries'
  delete a.notes.p2
  a.categories.push('Rent')
  assert.deepEqual(
    diffEntries(before, toEntries(a)).sort((x, y) => x.field.localeCompare(y.field)),
    [
      { field: 'categories', item: '', value: '["Groceries","Fun","Rent"]' },
      { field: 'edits', item: 'p3', value: '"Groceries"' },
      { field: 'notes', item: 'p2', value: null },
    ],
  )
})

test("merging: the server's choices win, this browser adds what the server lacks", () => {
  const server = new Map([
    [entryKey('edits', 'p1'), '"Groceries"'],
    [entryKey('categories', ''), '["Groceries","Fun"]'],
  ])
  const local = new Map([
    [entryKey('edits', 'p1'), '"Fun"'],
    [entryKey('edits', 'p2'), '"Fun"'],
    [entryKey('categories', ''), '["Fun","Pets"]'],
  ])
  const merged = mergeEntries(server, local)
  assert.equal(merged.get(entryKey('edits', 'p1')), '"Groceries"')
  assert.equal(merged.get(entryKey('edits', 'p2')), '"Fun"')
  assert.equal(merged.get(entryKey('categories', '')), '["Groceries","Fun","Pets"]') // no category goes missing
})

test('changes are sent in batches the server accepts', () => {
  const changes = Array.from({ length: 400 }, (_, i) => ({ field: 'edits', item: `payment-${i}`, value: '"Groceries"' }))
  const parts = batches(changes)
  assert.ok(parts.length > 1)
  assert.deepEqual(parts.flat(), changes)
  for (const part of parts) assert.ok(JSON.stringify({ changes: part }).length < 10_000)
})

test('the server refuses choices it does not know or cannot read', () => {
  assert.equal(checkChanges([{ field: 'edits', item: 'p1', value: '"Fun"' }, { field: 'notes', item: 'p2', value: null }]), null)
  assert.match(checkChanges([{ field: 'password', item: '', value: '1' }]), /Unknown/)
  assert.match(checkChanges([{ field: 'edits', item: 'p1', value: '{not json' }]), /could not be read/)
  assert.match(checkChanges([{ field: 'notes', item: 'p1', value: JSON.stringify('x'.repeat(9000)) }]), /too large/)
  assert.match(checkChanges('nope'), /at most/)
})

const APP = 'https://cashew.example'
function app({ client = null } = {}) {
  const people = { ann: person({ id: 'ann' }), bob: person({ id: 'bob' }) }
  const handle = createApp({
    client, store: memoryStore(), appUrl: APP, redirectUrl: `${APP}/api/callback`,
    auth: { name: 'fake', signIn: true, userOf: async (req) => people[req.headers['x-test-person']] ?? null },
  })
  return (method, path, as, body) =>
    handle({
      method, path, query: new URLSearchParams(), ip: '1.2.3.4', body: body ? JSON.stringify(body) : '',
      headers: { origin: APP, 'content-type': 'application/json', ...(as ? { 'x-test-person': as } : {}) },
    }).then((r) => ({ status: r.status, ...JSON.parse(r.body) }))
}

test('each person saves and loads their own choices, even before a bank is set up', async () => {
  const call = app() // no Enable Banking key
  assert.equal((await call('GET', '/api/choices')).status, 401)
  const saved = await call('POST', '/api/choices', 'ann', {
    changes: [
      { field: 'edits', item: 'p1', value: '"Fun"' },
      { field: 'edits', item: 'p1', value: '"Groceries"' }, // the last one counts
      { field: 'notes', item: 'p2', value: '"Gift"' },
    ],
  })
  assert.deepEqual(saved, { status: 200, saved: 2 })
  await call('POST', '/api/choices', 'ann', { changes: [{ field: 'notes', item: 'p2', value: null }] })
  const { entries } = await call('GET', '/api/choices', 'ann')
  assert.deepEqual(entries, [{ field: 'edits', item: 'p1', value: '"Groceries"' }])
  assert.deepEqual((await call('GET', '/api/choices', 'bob')).entries, []) // not Ann's
  assert.equal((await call('POST', '/api/choices', 'ann', { changes: [{ field: 'nope', item: '', value: '1' }] })).status, 400)
})

test('sqlChoices saves many rows per statement and deletes by person', async () => {
  const sent = []
  const db = { query: async (text, params) => (sent.push([text.replace(/\s+/g, ' ').trim(), params]), []) }
  const changes = [
    ...Array.from({ length: 150 }, (_, i) => ({ field: 'edits', item: `p${i}`, value: '"Fun"' })),
    { field: 'notes', item: 'p1', value: null },
  ]
  await sqlChoices(db).apply('ann', changes)
  assert.equal(sent.length, 3) // 100 + 50 saved, 1 delete
  const [first, second, del] = sent
  assert.match(first[0], /^INSERT INTO choices \(account, field, item, value, updated_at\) VALUES \(\?, \?, \?, \?, \?\)(, \(\?, \?, \?, \?, \?\)){99} ON CONFLICT \(account, field, item\) DO UPDATE/)
  assert.equal(first[1].length, 500)
  assert.equal(second[1].length, 250)
  assert.deepEqual(del, ['DELETE FROM choices WHERE account = ? AND ((field = ? AND item = ?))', ['ann', 'notes', 'p1']])
})
