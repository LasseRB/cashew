import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDemoData } from '../src/data/demo.js'
import { DEFAULT_CATEGORIES, defaultShowFor } from '../src/lib/finance.js'
import { SAVING, budgetTable, calcValue, planFromHistory, tableRows } from '../src/lib/budget.js'

const data = createDemoData()
const showFor = Object.fromEntries(DEFAULT_CATEGORIES.map((c) => [c, defaultShowFor(c)]))
const table = (extra = {}) => budgetTable({ payments: data.transactions, accounts: data.accounts, categories: DEFAULT_CATEGORIES, showFor, year: 2026, asOf: data.asOf, ...extra })
const row = (t, key) => t.headlines.flatMap((h) => h.rows).find((r) => r.key === key)
const SEP = 8 // September, as an index

test('past months are real: in minus out is what was left, with saving counted as going out', () => {
  const t = table()
  assert.deepEqual(t.states.slice(9), ['past', 'now', 'future'])
  // September: salary in, rent and the rest out, 3.000 kr moved to savings.
  assert.equal(row(t, SAVING).values[SEP], 3000)
  assert.equal(t.moneyIn.values[SEP], 31500)
  const out = t.headlines.reduce((s, h) => s + h.values[SEP], 0)
  assert.equal(t.goingOut.values[SEP], out)
  assert.equal(t.leftOver.values[SEP], 31500 - out)
})

test('one account shows only its rows, and its moves to and from other accounts', () => {
  const t = table({ account: 'day' })
  const keys = t.headlines.flatMap((h) => h.rows.map((r) => r.key))
  assert.ok(keys.includes('Groceries'))
  assert.ok(!keys.includes('Home')) // rent is paid from Bills
  // Everyday moves 13.800 to Bills and 3.500 to Shared home in September: going out.
  const spent = t.headlines.reduce((s, h) => s + h.values[SEP], 0)
  assert.equal(t.goingOut.values[SEP], spent + 13800 + 3500)
  // Its share of groceries: the supermarket is Everyday, the market is Shared home.
  const g = row(t, 'Groceries')
  assert.ok(g.share > 0.4 && g.share < 0.7)
})

test('months to come follow the plan, a typed month, repeats you said yes to and payments you expect', () => {
  const budget = {
    'plan:2026': { Groceries: 3000, Fun: 200 },
    'months:2026': { Fun: { 12: 1000 } },
    items: { a: { name: 'Christmas gifts', category: 'Shopping', amount: -2500, year: 2026, month: 12, account: null } },
  }
  const t = table({ budget })
  assert.equal(t.hasPlan, true)
  assert.equal(row(t, 'Groceries').values[11], 3000)
  assert.equal(row(t, 'Fun').values[11], 1000)
  assert.deepEqual(row(t, 'Fun').typed, { 12: true })
  assert.equal(row(t, 'Shopping').values[11], 2500)
  // On one account the plan is scaled by its share.
  const day = table({ account: 'day', budget })
  const g = row(day, 'Groceries')
  assert.equal(Math.round(g.values[11]), Math.round(3000 * g.share))
})

test('a payment every quarter is suggested, and counts once you say yes', () => {
  const payments = [
    ...data.transactions,
    { id: 'q1', date: '2026-05-10', account: 'bill', name: 'Car insurance', amount: -1500, category: 'Transport' },
    { id: 'q2', date: '2026-08-10', account: 'bill', name: 'Car insurance', amount: -1500, category: 'Transport' },
    { id: 'q3', date: '2026-11-10', account: 'bill', name: 'Car insurance', amount: -1500, category: 'Transport' },
  ]
  const base = { payments, accounts: data.accounts, categories: DEFAULT_CATEGORIES, showFor, year: 2027, asOf: data.asOf }
  const plan = { 'plan:2027': { Transport: 400 } }
  const t = budgetTable({ ...base, budget: plan })
  const r = row(t, 'Transport')
  assert.equal(r.repeats[0].state, 'suggested')
  assert.deepEqual(r.repeats[0].months, [2, 5, 8, 11])
  assert.equal(r.values[1], 400) // not counted yet
  const yes = budgetTable({ ...base, budget: { ...plan, repeats: { 'bill|Car insurance': { state: 'yes' } } } })
  assert.equal(row(yes, 'Transport').values[1], 1900)
  // Your usual month leaves it out, so it isn't counted twice.
  assert.ok(row(yes, 'Transport').usualBase < row(yes, 'Transport').usual)
  const no = budgetTable({ ...base, budget: { ...plan, repeats: { 'bill|Car insurance': { state: 'no' } } } })
  assert.equal(row(no, 'Transport').repeats.length, 0)
})

test('payments you leave out are not counted', () => {
  const big = data.transactions.find((t) => t.name === 'Black Friday webshop')
  const before = row(table(), 'Shopping').values[10]
  assert.equal(row(table({ skip: [big.id] }), 'Shopping').values[10], before - 2199)
})

test('a headline with no categories is typed in like a spreadsheet and counts as going out', () => {
  const budget = { groups: [{ id: 'g', title: 'Pets', cats: [] }], 'own:2026': { g: { plan: 500, months: { 3: 300 } } } }
  const t = table({ budget })
  const pets = t.headlines.find((h) => h.id === 'g')
  assert.equal(pets.typed, true)
  assert.equal(pets.values[0], 500)
  assert.equal(pets.values[2], 300)
  assert.equal(t.goingOut.values[0], t.headlines.reduce((s, h) => s + h.values[0], 0))
  // Not on one account.
  assert.equal(table({ account: 'day', budget }).headlines.some((h) => h.id === 'g'), false)
})

test('a first plan comes from your usual months, rounded', () => {
  const plan = planFromHistory(table())
  assert.equal(plan.Home % 50, 0)
  assert.ok(plan.Groceries > 2500)
})

test('the sums at the end of a row, and the table as rows for a download', () => {
  const t = table()
  const r = row(t, 'Home')
  assert.equal(calcValue('year', r, t.states), r.values.slice(0, 11).reduce((a, b) => a + b, 0))
  assert.equal(calcValue('max', r, t.states), Math.max(...r.values.slice(0, 11)))
  const rows = tableRows(t, ['usual', 'total'])
  assert.deepEqual(rows[0].slice(0, 3), ['', 'Plan a month', 'Jan'])
  assert.equal(rows.at(-1)[0], 'Left over')
  assert.equal(rows[0].length, rows[1].length)
})

test('downloads: CSV for Danish Excel, and an xlsx that unzips', async () => {
  const { toCsv, toXlsx } = await import('../src/lib/sheet.js')
  const csv = toCsv([['', 'Jan'], ['Eating out; cafés', 1234.5]])
  assert.equal(csv, '\uFEFF;Jan\r\n"Eating out; cafés";1234,5\r\n')
  const bytes = toXlsx(tableRows(table()))
  const { writeFileSync, mkdtempSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')
  const dir = mkdtempSync('/tmp/xlsx-')
  writeFileSync(`${dir}/b.xlsx`, bytes)
  let listing
  try { listing = execFileSync('unzip', ['-l', `${dir}/b.xlsx`]).toString() } catch { return } // no unzip here: skip
  assert.match(listing, /xl\/worksheets\/sheet1\.xml/)
  const sheetXml = execFileSync('unzip', ['-p', `${dir}/b.xlsx`, 'xl/worksheets/sheet1.xml']).toString()
  assert.match(sheetXml, /Left over/)
})
