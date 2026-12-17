import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoData } from '../src/data/demo.js'
import * as b from '../src/lib/balance.js'

const data = createDemoData()
const balanceOf = (id) => (id === 'all' ? data.accounts.reduce((s, a) => s + a.balance, 0) : data.accounts.find((a) => a.id === id).balance)

test('daily balances end on today\'s balance and step by each day\'s payments', () => {
  const s = b.dailyBalances(data.transactions, { account: 'day', balance: balanceOf('day'), asOf: data.asOf })
  assert.equal(s.days[0], '2026-09-01')
  assert.equal(s.days.at(-1), data.asOf)
  assert.equal(s.values.at(-1), balanceOf('day'))
  const nov29 = data.transactions.filter((t) => t.account === 'day' && t.date === '2026-11-30').reduce((x, t) => x + t.amount, 0)
  assert.equal(Math.round((s.values.at(-1) - s.values.at(-2)) * 100) / 100, nov29)
})

test('all accounts add up the accounts, so moves between them cancel', () => {
  const all = b.dailyBalances(data.transactions, { account: 'all', balance: balanceOf('all'), asOf: data.asOf })
  const parts = data.accounts.map((a) => b.dailyBalances(data.transactions, { account: a.id, balance: a.balance, asOf: data.asOf }))
  all.values.forEach((v, i) => assert.equal(Math.round(v), Math.round(parts.reduce((s, p) => s + p.values[i], 0))))
})

test('planned payments and days after today are left out', () => {
  const list = [
    { date: '2026-11-01', account: 'a', amount: -100 },
    { date: '2026-11-03', account: 'a', amount: -50 },
    { date: '2026-11-05', account: 'a', amount: -999, planned: true },
  ]
  const s = b.dailyBalances(list, { account: 'a', balance: 850, asOf: '2026-11-04' })
  assert.deepEqual(s.days, ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'])
  assert.deepEqual(s.values, [900, 900, 850, 850])
})

test('a month against the one before, from the 1st', () => {
  const s = b.dailyBalances(data.transactions, { account: 'all', balance: balanceOf('all'), asOf: data.asOf })
  const c = b.monthAgainstLast(s, '2026-11')
  assert.equal(c.before, '2026-10')
  assert.equal(c.now.length, 30)
  assert.equal(c.last.length, 31)
  assert.equal(b.monthAgainstLast(s, '2026-09').last, null) // no payments from August
  assert.equal(b.monthAgainstLast(s, '2026-01').before, '2025-12')
})

test('month-end guess follows the rest of last month', () => {
  assert.equal(b.monthEndGuess({ now: [100, 90], last: [200, 180, 150] }), 90 + (150 - 180))
  assert.equal(b.monthEndGuess({ now: [100], last: null }), null)
})

test('summary finds the highest and lowest day', () => {
  const s = b.summary(['a', 'b', 'c'], [5, 9, 1])
  assert.deepEqual(s.high, { value: 9, day: 'b' })
  assert.deepEqual(s.low, { value: 1, day: 'c' })
  assert.equal(s.average, 5)
  assert.equal(s.change, -4)
})

test('ranges only reach back as far as the payments do', () => {
  assert.deepEqual(b.rangesFor('2026-09-01', '2026-11-30').map((r) => r.id), ['1M', 'All'])
  assert.deepEqual(b.rangesFor('2024-12-15', '2026-11-30').map((r) => r.id), ['1M', '3M', '6M', '1Y', 'All'])
  assert.equal(b.addDays('2026-12-31', 1), '2027-01-01')
})
