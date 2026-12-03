import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcAccount, calcPayment, calcPeriod, calcValue, readCard } from '../src/lib/calcCard.js'

// readCard reads data-* attributes; dataset turns data-calc-label into calcLabel.
const el = (attrs) => ({
  dataset: Object.fromEntries(
    Object.entries(attrs)
      .filter(([k, v]) => k.startsWith('data-') && v !== null)
      .map(([k, v]) => [k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()), v]),
  ),
})

test('payments and accounts are read back by id', () => {
  assert.deepEqual(readCard(el(calcPayment('t1'))), { pay: 't1' })
  assert.deepEqual(readCard(el(calcAccount('a:2'))), { acct: 'a:2' })
})

test('other numbers keep the label, value and kind', () => {
  assert.deepEqual(readCard(el(calcValue('Groceries, November 2026', 3590.456, 'out'))), { label: 'Groceries, November 2026', value: 3590.46, kind: 'out' })
})

test('labels lose brackets and line breaks, which would end the @[…] name', () => {
  assert.equal(calcValue('A [b]\nc', 1)['data-calc-label'], 'A b c')
})

test('shift-click can be left to the card', () => {
  assert.equal(calcValue('x', 1)['data-calc-noshift'], null)
  assert.equal(calcValue('x', 1, 'num', { shift: false })['data-calc-noshift'], '')
})

test('anything else is not a card', () => {
  assert.equal(readCard(el({})), null)
  assert.equal(readCard(el({ 'data-calc-card': 'value', 'data-calc-value': '5' })), null)
})

test('period names the months, and the account unless it is all of them', () => {
  assert.equal(calcPeriod('2026-11', '2026-11', { id: 'all' }), 'November 2026')
  assert.equal(calcPeriod('2026-10', '2026-11', { id: 'a', name: 'Budget' }), 'October – November 2026, Budget')
})
