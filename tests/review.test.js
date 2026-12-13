import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoData } from '../src/data/demo.js'
import { DEFAULT_CATEGORIES, select, selectRange, summarise, upToDay } from '../src/lib/finance.js'
import { goalOutlook, monthReview, savingPace } from '../src/lib/review.js'
import { BRAND_WARP, warpPalette } from '../src/lib/warp.js'

const data = createDemoData()

test('month review matches the month summary and lists the biggest spending first', () => {
  const r = monthReview(data.transactions, { month: '2026-10', categories: DEFAULT_CATEGORIES })
  const s = summarise(select(data.transactions, '2026-10', 'all'))
  assert.equal(r.summary.moneyOut, s.moneyOut)
  assert.equal(r.mood, s.change >= 0 ? 'calm' : 'busy')
  assert.ok(r.top.length > 0 && r.top.length <= 3)
  for (let i = 1; i < r.top.length; i++) assert.ok(r.top[i - 1].value >= r.top[i].value)
  assert.ok(r.sorted <= r.payments)
  assert.equal(Math.round(r.compare.diff), Math.round(s.moneyOut - summarise(select(data.transactions, '2026-09', 'all')).moneyOut))
})

test('payments that need sorting are not a top category', () => {
  const tx = [
    { id: '1', account: 'a', date: '2026-11-02', amount: -900, name: 'X', category: 'Needs sorting' },
    { id: '2', account: 'a', date: '2026-11-03', amount: -100, name: 'Y', category: 'Transport' },
  ]
  const r = monthReview(tx, { month: '2026-11', categories: ['Transport'] })
  assert.deepEqual(r.top.map((t) => t.name), ['Transport'])
  assert.equal(r.top[0].share, 0.1)
  assert.equal(r.unsortedOut, 900)
})

test('the review counts the payments you sorted and where most went', () => {
  const tx = [
    { id: '1', account: 'a', date: '2026-11-02', amount: -50, name: 'A', category: 'Groceries' },
    { id: '2', account: 'a', date: '2026-11-03', amount: -60, name: 'B', category: 'Groceries' },
    { id: '3', account: 'a', date: '2026-11-04', amount: -70, name: 'C', category: 'Fun' },
    { id: '4', account: 'a', date: '2026-11-05', amount: -80, name: 'D', category: 'Needs sorting' },
    { id: '5', account: 'a', date: '2026-11-06', amount: -90, name: 'E', category: 'Fun' },
  ]
  const r = monthReview(tx, { month: '2026-11', sortedByYou: new Set(['1', '2', '3', '4']) })
  assert.deepEqual(r.byYou, { count: 3, into: { name: 'Groceries', count: 2 } })
  assert.equal(r.sorted, 4)
  assert.equal(r.payments, 5)
})

test('no comparison when the payments do not reach back far enough', () => {
  const first = monthReview(data.transactions, { month: '2026-09', categories: DEFAULT_CATEGORIES })
  assert.equal(first.compare, null)
  // Two months need the two months before; the demo starts in September
  assert.equal(monthReview(data.transactions, { from: '2026-10', month: '2026-11', categories: DEFAULT_CATEGORIES }).compare, null)
})

test('a review of several months adds them up and compares with as many months before', () => {
  const r = monthReview(data.transactions, { from: '2026-10', month: '2026-11', categories: DEFAULT_CATEGORIES })
  assert.equal(r.months, 2)
  assert.equal(r.summary.moneyOut, summarise(selectRange(data.transactions, '2026-10', '2026-11', 'all')).moneyOut)
  const one = monthReview(data.transactions, { from: '2026-11', month: '2026-11', categories: DEFAULT_CATEGORIES })
  assert.deepEqual([one.compare.from, one.compare.month], ['2026-10', '2026-10'])
})

test('a month that is still going is compared with the same days before', () => {
  const r = monthReview(data.transactions, { month: '2026-11', categories: DEFAULT_CATEGORIES, soFar: 10 })
  const before = upToDay(select(data.transactions, '2026-10', 'all'), 10)
  assert.equal(r.soFar, 10)
  assert.equal(Math.round(r.compare.diff), Math.round(r.summary.moneyOut - summarise(before).moneyOut))
})

test('review habits: regular place, biggest payment, weekdays and small payments', () => {
  const tx = [
    { id: '1', account: 'a', date: '2026-11-02', amount: -40, name: 'Cafe', category: 'Eating out' }, // Monday
    { id: '2', account: 'a', date: '2026-11-09', amount: -35, name: 'Cafe', category: 'Eating out' }, // Monday
    { id: '3', account: 'a', date: '2026-11-07', amount: -900, name: 'Shop', category: 'Shopping' }, // Saturday
    { id: '4', account: 'a', date: '2026-11-10', amount: 5000, name: 'Salary', category: 'Income' },
    { id: '5', account: 'a', date: '2026-11-11', amount: -500, name: 'To savings', transferTo: 'b' },
  ]
  const r = monthReview(tx, { month: '2026-11' })
  assert.deepEqual(r.regular, { name: 'Cafe', count: 2, value: 75 })
  assert.deepEqual(r.biggest, { name: 'Shop', date: '2026-11-07', value: 900 })
  assert.deepEqual(r.weekdays, [2, 0, 0, 0, 0, 1, 0])
  assert.equal(r.busiest, 0)
  assert.deepEqual(r.small, { count: 2, value: 75, under: 100 })
})

test('saving pace averages whole months before this one', () => {
  const tx = [
    { id: 'a', account: 's', date: '2026-08-02', amount: 1000, name: 'x' },
    { id: 'b', account: 's', date: '2026-09-02', amount: 2000, name: 'x' },
    { id: 'c', account: 's', date: '2026-10-02', amount: 3000, name: 'x' },
    { id: 'd', account: 's', date: '2026-11-02', amount: 99999, name: 'this month, not counted' },
  ]
  assert.deepEqual(savingPace(tx, 's', '2026-11-20'), { perMonth: 2000, months: 3 })
  assert.equal(savingPace(tx, 'other', '2026-11-20'), null)
})

test('goal outlook: progress, reached, and the month at this pace', () => {
  assert.deepEqual(goalOutlook({ balance: 20000, target: 15000, pace: null, asOf: '2026-12-13' }), { progress: 1, left: 0, reached: true, by: null })
  const o = goalOutlook({ balance: 9000, target: 15000, pace: { perMonth: 1000 }, asOf: '2026-12-13' })
  assert.equal(o.progress, 0.6)
  assert.equal(o.left, 6000)
  assert.equal(o.by, '2027-06')
  assert.equal(goalOutlook({ balance: 9000, target: 15000, pace: { perMonth: -50 }, asOf: '2026-12-13' }).by, null)
})

test('warp colours: brand without a colour, five hex stops with one', () => {
  assert.equal(warpPalette(null), BRAND_WARP)
  for (const c of ['green', '#12ab9f', '#ffffff']) {
    const p = warpPalette(c)
    assert.equal(p.length, 5)
    assert.ok(p.every((x) => /^#[0-9a-f]{6}$/.test(x)), c)
  }
})
