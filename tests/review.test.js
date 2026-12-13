import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoData } from '../src/data/demo.js'
import { DEFAULT_CATEGORIES, select, summarise } from '../src/lib/finance.js'
import { goalOutlook, monthReview, savingPace } from '../src/lib/review.js'
import { BRAND_WARP, warpPalette } from '../src/lib/warp.js'

const data = createDemoData()

test('month review matches the month summary and lists the biggest spending first', () => {
  const r = monthReview(data.transactions, { month: '2026-10', previousMonth: '2026-09', categories: DEFAULT_CATEGORIES })
  const s = summarise(select(data.transactions, '2026-10', 'all'))
  assert.equal(r.summary.moneyOut, s.moneyOut)
  assert.equal(r.mood, s.change >= 0 ? 'calm' : 'busy')
  assert.ok(r.top.length > 0 && r.top.length <= 3)
  for (let i = 1; i < r.top.length; i++) assert.ok(r.top[i - 1].value >= r.top[i].value)
  assert.ok(r.sorted <= r.payments)
  assert.equal(Math.round(r.compare.diff), Math.round(s.moneyOut - summarise(select(data.transactions, '2026-09', 'all')).moneyOut))
})

test('no comparison without the month before', () => {
  const r = monthReview(data.transactions, { month: '2026-10', previousMonth: '1999-01', categories: DEFAULT_CATEGORIES })
  assert.equal(r.compare, null)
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
