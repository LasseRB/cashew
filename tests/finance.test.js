import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoData } from '../src/data/demo.js'
import * as f from '../src/lib/finance.js'
import { accountLabels, balanceText, initials, kr, monthLabel, periodName, rangeLabel, signed } from '../src/lib/format.js'

const data = createDemoData()
const months = ['2026-09', '2026-10', '2026-11']

test('transfers cancel out and are not income or spending', () => {
  for (const m of months) {
    const all = f.select(data.transactions, m, 'all')
    const s = f.summarise(all)
    assert.equal(s.moved, 0)
    const perAccount = data.accounts.reduce((sum, a) => sum + f.summarise(f.select(data.transactions, m, a.id)).change, 0)
    assert.equal(perAccount, s.inMinusOut)
  }
})

test('category totals add up to money in and money out', () => {
  for (const m of months) {
    const list = f.select(data.transactions, m, 'all')
    const s = f.summarise(list)
    for (const [dir, expected] of [['out', s.moneyOut], ['in', s.moneyIn]]) {
      const rows = f.categoryTotals(list, f.DEFAULT_CATEGORIES, dir)
      assert.equal(rows.reduce((sum, r) => sum + r.value, 0), expected)
    }
  }
})

test('categorising reaches matching unsorted payments only', () => {
  const target = data.transactions.find((t) => t.name === 'CARD 4821 NORDWEB')
  const hits = f.matching(data.transactions, target)
  assert.equal(hits.length, 3)
  assert.ok(hits.every((t) => t.name === target.name))
})

test('recurring estimate skips payments that vary or repeat within a month', () => {
  const names = f.estimateRecurring(data.transactions, data.asOf).map((e) => e.name)
  for (const yes of ['Rent', 'Student loan', 'Phone plan']) assert.ok(names.includes(yes), yes)
  for (const no of ['Electricity', 'Corner Supermarket', 'MobilePay A. Jensen', 'Cinema tickets', 'Black Friday webshop']) {
    assert.ok(!names.includes(no), no)
  }
})

test('scheduled replaces expected, with no duplicates', () => {
  const items = f.upcoming(data, 'all')
  const rent = items.filter((p) => p.name === 'Rent')
  assert.equal(rent.length, 1)
  assert.equal(rent[0].source, 'scheduled')
  assert.ok(items.every((p) => !p.transferTo && p.date > data.asOf && p.date <= '2026-12-31'))
})

test('one account includes its recurring transfers', () => {
  const items = f.upcoming(data, 'bill')
  assert.ok(items.some((p) => p.name === 'From Everyday' && p.amount === 13800))
})

test('forecast keeps money going out and coming in apart', () => {
  assert.deepEqual(f.forecast(1000, [{ amount: -1500 }, { amount: 800 }]),
    { goingOut: 1500, comingIn: 800, afterOut: -500, afterBoth: 300 })
})

test('month rollover and formatting', () => {
  assert.equal(f.addMonth('2026-12'), '2027-01')
  assert.equal(kr(-9200), '9.200 kr')
  assert.equal(signed(-5), '−5 kr')
  assert.equal(monthLabel('2026-11'), 'November 2026')
  assert.equal(initials('MobilePay A. Jensen'), 'AJ')
})

test('a month still going is compared with the same days of the month before', () => {
  assert.equal(f.daysSoFar('2026-12', '2026-12-01'), 1)
  assert.equal(f.daysSoFar('2026-11', '2026-12-01'), null) // past month
  assert.equal(f.daysSoFar('2026-11', '2026-11-30'), null) // last day: complete
  assert.equal(f.daysSoFar('2028-02', '2028-02-28'), 28) // leap year
  const list = [{ date: '2026-11-01' }, { date: '2026-11-15' }, { date: '2026-11-30' }]
  assert.equal(f.upToDay(list, 1).length, 1)
  assert.equal(f.upToDay(list, 15).length, 2)
  assert.equal(f.lastDay('2026-11', 31), 30)
  assert.equal(f.lastDay('2026-11', 5), 5)
})

test('initials skip words that are not names', () => {
  assert.equal(initials('Grundkonto …1555'), 'G')
  assert.equal(initials('Private Banking konto'), 'PB')
})

test('statistics add up and compare with the months before', () => {
  const months = ['2026-09', '2026-10', '2026-11']
  const s = f.statistics(data.transactions, { months, month: '2026-11', account: 'all', categories: f.DEFAULT_CATEGORIES })
  assert.deepEqual(s.months, months)
  assert.equal(Math.round(s.summary.moneyOut), 21338)
  assert.equal(Math.round(s.previousOut), 19013)
  assert.equal(Math.round(s.categories.reduce((sum, c) => sum + c.value, 0)), Math.round(s.summary.moneyOut))
  assert.equal(s.categories[0].name, 'Home')
  const shopping = s.categories.find((c) => c.name === 'Shopping')
  assert.deepEqual(shopping.values.map(Math.round), [260, 845, 2589])
  assert.equal(Math.round(shopping.vsAverage * 100), 110)
  assert.equal(shopping.biggest.name, 'Black Friday webshop')
  assert.equal(s.changes[0].name, 'Shopping')
  assert.ok(s.changes.every((c) => c.change > 0 && c.name !== f.UNSORTED))
  assert.equal(s.places[0].name, 'Rent')
  assert.equal(s.places.find((p) => p.name === 'Corner Supermarket').count, 5)
  assert.ok(s.perMonth.every((m) => m.moneyIn > 0 && m.moneyOut > 0))
})

test('statistics for the first month have nothing to compare with', () => {
  const s = f.statistics(data.transactions, { months: ['2026-09', '2026-10', '2026-11'], month: '2026-09', account: 'day', categories: f.DEFAULT_CATEGORIES })
  assert.equal(s.months.length, 1)
  assert.equal(s.previousOut, null)
  assert.ok(s.categories.every((c) => c.change === null && c.vsAverage === null))
  assert.deepEqual(s.changes, [])
})

test('a month still going is compared with the same days before', () => {
  const list = [
    { date: '2026-11-02', account: 'a', name: 'Shop', amount: -100, category: 'Shopping' },
    { date: '2026-11-20', account: 'a', name: 'Shop', amount: -900, category: 'Shopping' },
    { date: '2026-12-01', account: 'a', name: 'Shop', amount: -150, category: 'Shopping' },
  ]
  const s = f.statistics(list, { months: ['2026-11', '2026-12'], month: '2026-12', account: 'all', categories: ['Shopping'], soFar: 5 })
  assert.equal(s.previousOut, 100)
  assert.equal(s.categories[0].change, 50)
})

test('statistics can cover any range of months', () => {
  const months = ['2026-09', '2026-10', '2026-11']
  const all = f.statistics(data.transactions, { months, month: '2026-11', account: 'all', categories: f.DEFAULT_CATEGORIES, from: '2026-09' })
  assert.deepEqual(all.months, months)
  const two = f.statistics(data.transactions, { months, month: '2026-11', account: 'all', categories: f.DEFAULT_CATEGORIES, from: '2026-10' })
  assert.deepEqual(two.months, ['2026-10', '2026-11'])
  assert.equal(Math.round(two.span.moneyOut), Math.round(two.perMonth.reduce((s, m) => s + m.moneyOut, 0)))
  // A start after the month shown falls back to the default.
  const late = f.statistics(data.transactions, { months, month: '2026-10', account: 'all', categories: f.DEFAULT_CATEGORIES, from: '2026-11' })
  assert.deepEqual(late.months, ['2026-09', '2026-10'])
})

test('a range of months includes both ends', () => {
  const list = f.selectRange(data.transactions, '2026-10', '2026-11', 'all')
  assert.equal(list.length, f.select(data.transactions, '2026-10', 'all').length + f.select(data.transactions, '2026-11', 'all').length)
  assert.deepEqual(f.selectRange(data.transactions, '2026-11', '2026-11', 'all'), f.select(data.transactions, '2026-11', 'all'))
})

test('month ranges are named plainly', () => {
  assert.equal(rangeLabel('2026-12', '2026-12'), 'December 2026')
  assert.equal(rangeLabel('2026-10', '2026-12'), 'October – December 2026')
  assert.equal(rangeLabel('2025-11', '2026-02'), 'November 2025 – February 2026')
  assert.equal(periodName('2026-10', '2026-12'), 'October to December')
})

test('categories can be offered for money out, money in or both', () => {
  assert.equal(f.defaultShowFor('Groceries'), 'out')
  assert.equal(f.defaultShowFor('Salary'), 'in')
  assert.equal(f.defaultShowFor('My own'), 'both')
  assert.ok(f.showsFor('both', 'in') && f.showsFor(undefined, 'out'))
  assert.ok(f.showsFor('out', 'out') && !f.showsFor('out', 'in'))
})

test('gridline steps are round numbers', () => {
  assert.equal(f.niceStep(32239), 20000)
  assert.equal(f.niceStep(32239, 4), 10000)
  assert.equal(f.niceStep(2500), 1000)
  assert.equal(f.niceStep(0), 1)
})

test('short account labels add digits only when names repeat', () => {
  const labels = accountLabels([
    { id: 'a', name: 'Superløn', number: '2030 1544119878' },
    { id: 'b', name: 'Superløn', number: '2030 1544110337' },
    { id: 'c', name: 'Budgetkonto', number: '2030 1544119653' },
    { id: 'd', name: 'Budgetkonto' },
  ])
  assert.equal(labels.get('a'), 'Superløn …9878')
  assert.equal(labels.get('b'), 'Superløn …0337')
  assert.equal(labels.get('c'), 'Budgetkonto …9653')
  assert.equal(labels.get('d'), 'Budgetkonto') // no number to tell it apart by
  assert.equal(balanceText(-16678.21), '−16.678 kr')
  assert.equal(balanceText(123.6), '124 kr')
})
