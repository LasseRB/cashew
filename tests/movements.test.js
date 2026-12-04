import test from 'node:test'
import assert from 'node:assert/strict'
import { daysBefore, latestMovements, markFor, matchMarks, newSince, nextVisits, resolveMarks, reviewAtLogin, withoutMark } from '../src/lib/movements.js'

const t = (id, date, account, amount, extra = {}) => ({ id, date, account, name: id, amount, category: 'Other', ...extra })
const list = [
  t('old', '2026-11-20', 'day', -50),
  t('salary', '2026-12-01', 'day', 31500, { category: 'Salary' }),
  t('rent', '2026-12-01', 'bill', -9200),
  t('toBill', '2026-12-01', 'day', -13800, { transferTo: 'bill' }),
  t('fromDay', '2026-12-01', 'bill', 13800, { transferTo: 'day' }),
  t('toSave', '2026-12-02', 'day', -2000, { transferTo: 'save' }),
  t('fromDay2', '2026-12-02', 'save', 2000, { transferTo: 'day' }),
  t('toHome', '2026-12-02', 'day', -3500, { transferTo: 'home' }),
  t('fromDay3', '2026-12-02', 'home', 3500, { transferTo: 'day' }),
  t('onlyIn', '2026-12-02', 'save', 100, { transferTo: 'home' }),
]

test('totals and days from the given day on, newest first', () => {
  const r = latestMovements(list, { since: '2026-12-01' })
  assert.equal(r.moneyIn, 31500)
  assert.equal(r.moneyOut, 9200)
  assert.equal(r.moved, 13800 + 2000 + 3500 + 100) // each move once, the one-sided move in too
  assert.deepEqual(r.days.map((d) => d.date), ['2026-12-02', '2026-12-01'])
  assert.deepEqual(r.days[1].items.map((i) => i.payment?.id ?? i.kind), ['salary', 'rent', 'moved'])
})

test('moves out of one account on a day become one line', () => {
  const [dec2] = latestMovements(list, { since: '2026-12-01' }).days
  const out = dec2.items.find((i) => i.side === 'out')
  assert.equal(out.account, 'day')
  assert.equal(out.amount, 5500)
  assert.deepEqual(out.parts.map((p) => [p.other, p.amount]), [['save', 2000], ['home', 3500]])
  const lonely = dec2.items.find((i) => i.side === 'in')
  assert.equal(lonely.account, 'home') // came from home, the other side is missing
})

test('one account shows its own moves out and in', () => {
  const r = latestMovements(list, { since: '2026-12-01', account: 'bill' })
  assert.equal(r.moneyOut, 9200)
  assert.equal(r.moved, 13800)
  const line = r.days[0].items.find((i) => i.kind === 'moved')
  assert.deepEqual([line.side, line.account, line.amount], ['in', 'day', 13800])
})

test('daysBefore crosses months', () => {
  assert.equal(daysBefore('2026-12-03', 6), '2026-11-27')
})

const pay = (id, date, account, amount, name) => ({ id, date, account, name, amount, category: 'Other' })
const at = (iso) => new Date(iso)

test('first visit: nothing to compare with', () => {
  const first = nextVisits(null, at('2026-12-01T08:00:00Z'), [pay('a', '2026-12-01', 'day', -5, 'Shop')])
  assert.deepEqual(first, { v: 2, previous: null, started: '2026-12-01T08:00:00.000Z', seen: ['day|-500|shop'], before: null })
  assert.equal(newSince(first, [], null, '2026-12-01'), null)
})

test('logged in earlier today and nothing new: nothing shows', () => {
  const list = [pay('salary', '2026-12-03', 'day', 100, 'Salary'), pay('rent', '2026-12-03', 'bill', -50, 'Rent')]
  let v = nextVisits(null, at('2026-12-03T08:00:00Z'), list)
  v = nextVisits(v, at('2026-12-03T14:00:00Z'), list)
  const r = latestMovements(list, { only: newSince(v, list, '2026-12-03', '2026-12-03') })
  assert.equal(r.count, 0)
})

test('the bank giving a payment a new id or a booking date does not make it new', () => {
  const morning = [pay('id-1', '2026-12-01', 'day', -7500, 'To Faelles'), pay('id-2', '2026-12-02', 'day', -48, 'Cafe')]
  let v = nextVisits(null, at('2026-12-03T08:00:00Z'), morning)
  // Evening: new ids from the bank, the cafe now booked a day later, and one real new payment.
  const evening = [
    pay('x-1', '2026-12-01', 'day', -7500, 'To Faelles'),
    pay('x-2', '2026-12-03', 'day', -48, 'Cafe'),
    pay('x-3', '2026-12-03', 'day', -120, 'Bakery'),
  ]
  v = nextVisits(v, at('2026-12-03T20:00:00Z'), evening)
  const isNew = newSince(v, evening, '2026-12-03', '2026-12-03')
  assert.deepEqual(evening.filter(isNew).map((t) => t.id), ['x-3'])
})

test('a second payment just like one you saw is new (the newest one)', () => {
  const before = [pay('c1', '2026-12-01', 'day', -45, 'Cafe')]
  let v = nextVisits(null, at('2026-12-01T08:00:00Z'), before)
  const now = [...before, pay('c2', '2026-12-03', 'day', -45, 'Cafe')]
  v = nextVisits(v, at('2026-12-03T08:00:00Z'), now)
  assert.deepEqual(now.filter(newSince(v, now, '2026-12-01', '2026-12-03')).map((t) => t.id), ['c2'])
})

test('payments dated after today are never new', () => {
  let v = nextVisits(null, at('2026-12-01T08:00:00Z'), [])
  const list = [pay('planned', '2026-12-30', 'day', -5450, 'Boligkob'), pay('today', '2026-12-03', 'day', -10, 'Shop')]
  v = nextVisits(v, at('2026-12-03T08:00:00Z'), list.filter((t) => t.date <= '2026-12-03'))
  assert.deepEqual(list.filter(newSince(v, list, '2026-12-01', '2026-12-03')).map((t) => t.id), ['today'])
})

test('a reload within the hour is the same visit and adds to what you have seen', () => {
  const saved = { v: 2, previous: '2026-12-01T08:00:00Z', started: '2026-12-03T09:00:00Z', seen: ['day|-500|shop'], before: [] }
  const visit = nextVisits(saved, at('2026-12-03T09:20:00Z'), [pay('a', '2026-12-03', 'day', -5, 'Shop'), pay('b', '2026-12-03', 'day', -5, 'Shop')])
  assert.equal(visit.previous, '2026-12-01T08:00:00Z')
  assert.deepEqual(visit.before, [])
  assert.deepEqual(visit.seen, ['day|-500|shop', 'day|-500|shop'])
})

test('opening the app often still makes new visits: the hour counts from the start', () => {
  const list = [pay('a', '2026-12-03', 'day', -5, 'Shop')]
  let v = nextVisits(null, at('2026-12-03T08:00:00Z'), list)
  v = nextVisits(v, at('2026-12-03T08:40:00Z'), list)
  assert.equal(v.started, '2026-12-03T08:00:00.000Z')
  v = nextVisits(v, at('2026-12-03T09:20:00Z'), list)
  assert.equal(v.previous, '2026-12-03T08:00:00.000Z')
  assert.equal(list.filter(newSince(v, list, '2026-12-03', '2026-12-03')).length, 0)
})

test('visits saved by older versions (bank ids) start over but keep when you were here', () => {
  const v = nextVisits({ previous: '2026-12-01T08:00:00Z', started: '2026-12-03T08:00:00Z', seen: ['id-1'], before: ['id-1'] }, at('2026-12-03T12:00:00Z'), [])
  assert.equal(v.previous, '2026-12-03T08:00:00Z')
  assert.equal(v.before, null)
  const isNew = newSince(v, [], '2026-12-03', '2026-12-03')
  assert.equal(isNew({ date: '2026-12-03' }), false) // falls back to days after that one
  assert.equal(isNew({ date: '2026-12-04' }), false) // and never after today
})

const unsortedPay = (id, date, name, amount = -10) => ({ id, date, account: 'day', name, amount, category: 'Needs sorting' })
const needsSorting = (t) => t.category === 'Needs sorting'

test('marks find their payment by id, or by what it is when the bank changed the id', () => {
  const list = [unsortedPay('a', '2026-12-01', 'Cafe'), unsortedPay('new-id', '2026-12-02', 'Shop')]
  const marks = [{ id: 'a', key: 'day|-1000|cafe', date: '2026-12-01' }, { id: 'old-id', key: 'day|-1000|shop', date: '2026-12-01' }]
  assert.deepEqual([...matchMarks(marks, list)].sort(), ['a', 'new-id'])
  // Not a payment from before the mark was made.
  assert.equal(matchMarks([{ id: 'gone', key: 'day|-1000|shop', date: '2026-12-03' }], list).size, 0)
})

test('with keep on, new payments that need a category stay for the next login', () => {
  const list = [unsortedPay('a', '2026-12-01', 'Cafe'), { ...unsortedPay('b', '2026-12-01', 'Rent'), category: 'Home' }]
  const first = reviewAtLogin(null, { visit: 'v1', transactions: list, isNew: () => true, unsorted: needsSorting, keep: true })
  assert.deepEqual(first.stored.kept.map((m) => m.id), ['a'])
  assert.equal(first.keptIds.size, 0) // new this visit anyway
  const next = reviewAtLogin(first.stored, { visit: 'v2', transactions: list, isNew: () => false, unsorted: needsSorting, keep: true })
  assert.deepEqual([...next.keptIds], ['a'])
  // Sorted since: it drops off.
  const sorted = [{ ...list[0], category: 'Food' }, list[1]]
  const after = reviewAtLogin(next.stored, { visit: 'v3', transactions: sorted, isNew: () => false, unsorted: needsSorting, keep: true })
  assert.equal(after.keptIds.size, 0)
  assert.deepEqual(after.stored.kept, [])
})

test('keep off forgets; seen marks last one visit and are not kept', () => {
  const list = [unsortedPay('a', '2026-12-01', 'Cafe'), unsortedPay('b', '2026-12-01', 'Shop')]
  const off = reviewAtLogin({ visit: 'v1', kept: [markFor(list[0])], seen: [] }, { visit: 'v2', transactions: list, isNew: () => true, unsorted: needsSorting, keep: false })
  assert.deepEqual(off.stored.kept, [])
  const saved = { visit: 'v1', kept: [], seen: [markFor(list[1])] }
  const reload = reviewAtLogin(saved, { visit: 'v1', transactions: list, isNew: () => true, unsorted: needsSorting, keep: true })
  assert.deepEqual(reload.stored.kept.map((m) => m.id), ['a'])
  assert.equal(reload.stored.seen.length, 1)
  const later = reviewAtLogin(reload.stored, { visit: 'v2', transactions: list, isNew: () => false, unsorted: needsSorting, keep: true })
  assert.deepEqual(later.stored.seen, [])
})

test('two alike payments: each mark finds its own, and removing one keeps the other', () => {
  const list = [unsortedPay('c1', '2026-12-01', 'Cafe'), unsortedPay('c2', '2026-12-02', 'Cafe')]
  const marks = [markFor(list[0]), { ...markFor(list[1]), id: 'old-id' }]
  assert.deepEqual(resolveMarks(marks, list).map((r) => r.payment?.id), ['c1', 'c2'])
  assert.deepEqual(withoutMark(marks, list, 'c2').map((m) => m.id), ['c1'])
  assert.equal(resolveMarks([{ ...markFor(list[0]), id: 'x', date: '2026-12-05' }], list)[0].payment, null)
})
