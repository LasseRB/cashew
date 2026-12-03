import test from 'node:test'
import assert from 'node:assert/strict'
import { daysBefore, isNewSince, latestMovements, nextVisits } from '../src/lib/movements.js'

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

test('a new visit compares with the payments seen at the last one', () => {
  const first = nextVisits(null, new Date('2026-12-01T08:00:00Z'), ['a', 'b'])
  assert.deepEqual(first, { previous: null, started: '2026-12-01T08:00:00.000Z', seen: ['a', 'b'], before: null })
  assert.equal(isNewSince(first, null), null) // first visit: nothing to compare with

  const later = nextVisits(first, new Date('2026-12-03T09:00:00Z'), ['a', 'b', 'c'])
  assert.equal(later.previous, '2026-12-01T08:00:00.000Z')
  assert.deepEqual(later.before, ['a', 'b'])
  const isNew = isNewSince(later, '2026-12-01')
  // New by id, whatever its date: the bank booked 'c' with an older date.
  assert.equal(isNew({ id: 'a', date: '2026-12-03' }), false)
  assert.equal(isNew({ id: 'c', date: '2026-11-20' }), true)
})

test('a reload within the hour is the same visit', () => {
  const visit = nextVisits({ previous: '2026-12-01T08:00:00Z', started: '2026-12-03T09:00:00Z', seen: ['a', 'b'], before: ['a'] }, new Date('2026-12-03T09:20:00Z'), ['a', 'b', 'c'])
  assert.equal(visit.previous, '2026-12-01T08:00:00Z')
  assert.deepEqual(visit.before, ['a']) // b is still new this visit
  assert.deepEqual(visit.seen, ['a', 'b', 'c'])
})

test('logged in earlier today and nothing new: nothing shows', () => {
  const visit = nextVisits({ previous: null, started: '2026-12-03T08:00:00Z', seen: ['salary', 'rent'], before: null }, new Date('2026-12-03T14:00:00Z'), ['salary', 'rent'])
  const r = latestMovements([t('salary', '2026-12-03', 'day', 100), t('rent', '2026-12-03', 'bill', -50)], { only: isNewSince(visit, '2026-12-03') })
  assert.equal(r.count, 0)
  assert.deepEqual(r.days, [])
})

test('visits saved before seen payments were kept fall back to later days', () => {
  const old = nextVisits({ previous: null, latest: '2026-12-03T08:00:00Z' }, new Date('2026-12-03T14:00:00Z'), ['x'])
  assert.equal(old.before, null)
  const isNew = isNewSince(old, '2026-12-03')
  assert.equal(isNew({ id: 'x', date: '2026-12-03' }), false)
  assert.equal(isNew({ id: 'y', date: '2026-12-04' }), true)
})

test('timeline day names', async () => {
  const { dayName, localToday } = await import('../src/lib/format.js')
  assert.equal(dayName('2026-12-03', '2026-12-03'), 'Today')
  assert.equal(dayName('2026-11-30', '2026-12-01'), 'Yesterday')
  assert.equal(dayName('2026-12-02', '2026-12-03'), 'Yesterday')
  assert.equal(dayName('2026-11-25', '2026-12-03'), 'Wednesday 25 November')
  assert.equal(localToday(new Date(2026, 0, 5, 23, 30)), '2026-01-05')
})

test('opening the app often still makes new visits: the hour counts from the start', () => {
  let v = nextVisits(null, new Date('2026-12-03T08:00:00Z'), ['a'])
  v = nextVisits(v, new Date('2026-12-03T08:40:00Z'), ['a']) // same visit
  assert.equal(v.started, '2026-12-03T08:00:00.000Z')
  v = nextVisits(v, new Date('2026-12-03T09:20:00Z'), ['a']) // 40 minutes later, but 80 after the start
  assert.equal(v.previous, '2026-12-03T08:00:00.000Z')
  assert.deepEqual(v.before, ['a'])
  assert.equal(latestMovements([t('a', '2026-12-03', 'day', -5)], { only: isNewSince(v, '2026-12-03') }).count, 0)
})

test('visits saved by older versions (sliding `latest`) carry on', () => {
  const v = nextVisits({ previous: null, latest: '2026-12-03T08:00:00Z' }, new Date('2026-12-03T12:00:00Z'), ['a'])
  assert.equal(v.previous, '2026-12-03T08:00:00Z')
  assert.equal(v.before, null) // no ids then: falls back to days after that one
  assert.equal(isNewSince(v, '2026-12-03')({ id: 'a', date: '2026-12-03' }), false)
})
