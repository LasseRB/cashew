import assert from 'node:assert/strict'
import { test } from 'node:test'
import { kindOf, subscriptionCategories, subscriptionsOverview } from '../src/lib/subscriptions.js'

let n = 0
const pay = (date, name, amount, extra = {}) => ({ id: `p${n++}`, date, account: 'a', name, amount, category: 'Home', ...extra })
const monthly = (name, amount, day, extra = {}) =>
  ['2026-08', '2026-09', '2026-10', '2026-11'].map((m) => pay(`${m}-${day}`, name, amount, extra))
const categories = ['Home', 'Subscriptions', 'Fun']

test('known services get a kind; unknown names none', () => {
  assert.equal(kindOf('Netflix.com'), 'tv')
  assert.equal(kindOf('Forretning: Dropbox'), 'software')
  assert.equal(kindOf('SPOTIFY P2F3A'), 'audio')
  assert.equal(kindOf('Telia Danmark'), 'phone')
  assert.equal(kindOf('Boligforeningen'), null)
  assert.deepEqual(subscriptionCategories(['Home', 'Abonnementer', 'Subscriptions']), ['Abonnementer', 'Subscriptions'])
})

test('regular bills split into subscriptions and other regular payments', () => {
  const list = [
    ...monthly('Netflix', -129, 15),
    ...monthly('Rent', -9200, 1),
    ...monthly('Gym club', -249, 3),
    ...monthly('Phone & co', -99, 7, { category: 'Subscriptions' }),
  ]
  const o = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories })
  assert.deepEqual(o.groups.map((g) => [g.kind, g.items.map((s) => s.name)]), [['fitness', ['Gym club']], ['tv', ['Netflix']], ['other', ['Phone & co']]])
  assert.deepEqual(o.others.map((s) => s.name), ['Rent'])
  assert.equal(o.count, 3)
  assert.equal(o.monthly, 477)
  assert.equal(o.yearly, 5724)
})

test('yearly ones count a twelfth a month', () => {
  const list = [pay('2025-03-02', 'Dropout', -493.5), pay('2026-03-02', 'Dropout', -493.5)]
  const o = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories })
  const [s] = o.groups[0].items
  assert.equal(s.every, 12)
  assert.equal(s.monthly, 41.13)
})

test('a known service that is not a regular bill shows as maybe', () => {
  // In "Fun", so not a bill, and a day that moves around.
  const list = [pay('2026-09-02', 'Amazon Prime Video', -69, { category: 'Fun' }), pay('2026-10-12', 'Amazon Prime Video', -69, { category: 'Fun' }), pay('2026-11-09', 'Amazon Prime Video', -69, { category: 'Fun' })]
  const o = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories })
  assert.equal(o.count, 0)
  assert.deepEqual(o.maybe.map((s) => [s.name, s.every]), [['Amazon Prime Video', 1]])
  // Yes: a subscription. No: gone.
  const yes = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories, marks: { 'a|Amazon Prime Video': 'yes' } })
  assert.equal(yes.count, 1)
  assert.equal(yes.maybe.length, 0)
  const no = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories, marks: { 'a|Amazon Prime Video': 'no' } })
  assert.equal(no.count + no.maybe.length, 0)
})

test('shops, stopped ones and one-off payments are not guessed', () => {
  const list = [
    // Several a month: in-app purchases, not a subscription.
    pay('2026-10-02', 'Apple.com/bill', -9), pay('2026-10-20', 'Apple.com/bill', -29), pay('2026-11-04', 'Apple.com/bill', -9),
    // Monthly once, then not for half a year.
    pay('2026-03-02', 'HBO Max', -79, { category: 'Fun' }), pay('2026-04-02', 'HBO Max', -79, { category: 'Fun' }),
    // Just once.
    pay('2026-11-02', 'Viaplay', -149),
  ]
  const o = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories })
  assert.equal(o.count + o.maybe.length, 0)
  // Said yes to the in-app purchases: a month's average over the last year.
  const yes = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories, marks: { 'a|Apple.com/bill': 'yes' } })
  assert.equal(yes.count, 1)
  assert.equal(yes.groups[0].items[0].monthly, 23.5)
})

test('another regular payment can be called a subscription, and one not', () => {
  const list = [...monthly('Rent', -9200, 1), ...monthly('Spotify', -109, 12)]
  const o = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories, marks: { 'a|Rent': 'yes', 'a|Spotify': 'no' } })
  assert.deepEqual(o.groups.flatMap((g) => g.items.map((s) => s.name)), ['Rent'])
  assert.deepEqual(o.others.map((s) => s.name), ['Spotify'])
})

test('a new price shows the old one, and accounts are kept apart', () => {
  const list = [pay('2026-09-12', 'Spotify', -99), pay('2026-10-12', 'Spotify', -99), pay('2026-11-12', 'Spotify', -109), { ...pay('2026-11-15', 'Netflix', -129), account: 'b' }, { ...pay('2026-10-15', 'Netflix', -129), account: 'b' }, { ...pay('2026-09-15', 'Netflix', -129), account: 'b' }]
  const o = subscriptionsOverview({ transactions: list, asOf: '2026-11-30', categories, account: 'a' })
  const all = o.groups.flatMap((g) => g.items)
  assert.deepEqual(all.map((s) => [s.name, s.amount, s.wasAmount]), [['Spotify', 109, 99]])
})
