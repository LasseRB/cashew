import test from 'node:test'
import assert from 'node:assert/strict'
import { UNSORTED } from '../src/lib/finance.js'
import { suggestCategories, words } from '../src/lib/suggest.js'

const categories = ['Groceries', 'Eating out', 'Transport', 'Fun', 'Salary']
let n = 0
const pay = (name, amount, category = UNSORTED, extra = {}) => ({ id: `p${n++}`, date: '2026-11-01', account: 'a', name, amount, category, ...extra })

test('words drop card numbers and punctuation', () => {
  assert.deepEqual(words('Dankort-nota NETTO Slocher 7488'), ['dankort', 'nota', 'netto', 'slocher', '7488'])
  assert.deepEqual(words("McDonald's"), ['mcdonald', 's'])
  assert.deepEqual(words('DK-NOTAC5191 365 VALBY'), ['dk', '365', 'valby'])
  assert.deepEqual(words('Visa køb 90.00 REMA 1000 Den 04.06'), ['visa', 'køb', 'rema', '1000', 'den'])
})

test('number shop names count, and longer names win', () => {
  const groceries = suggestCategories([pay('365 VALBY', -50)], { categories: ['Groceries', 'Subscriptions'] })
  assert.equal(groceries[0].category, 'Groceries')
  const office = suggestCategories([pay('Microsoft 365', -79)], { categories: ['Groceries', 'Subscriptions'] })
  assert.equal(office[0].category, 'Subscriptions')
})

test('a name you sorted before gets your usual category', () => {
  const list = [pay('Corner Supermarket', -100, 'Groceries'), pay('Corner Supermarket', -80, 'Groceries'), pay('Corner Supermarket', -50)]
  const [g] = suggestCategories(list, { categories })
  assert.equal(g.category, 'Groceries')
  assert.deepEqual(g.ids, [list[2].id])
  assert.equal(g.reason.kind, 'same')
  assert.equal(g.reason.count, 2)
})

test('a name you sorted both ways is left alone', () => {
  const list = [pay('MobilePay A. Jensen', -100, 'Fun'), pay('MobilePay A. Jensen', -80, 'Eating out'), pay('MobilePay A. Jensen', -50)]
  assert.deepEqual(suggestCategories(list, { categories }), [])
})

test('a similar name needs two agreeing payments; known shops fill in', () => {
  const two = [pay('NETTO AARHUS', -100, 'Fun'), pay('Netto Slocher', -90, 'Fun'), pay('Dankort-nota NETTO VIBY 7488', -40)]
  assert.equal(suggestCategories(two, { categories })[0].category, 'Fun')
  assert.equal(suggestCategories(two, { categories })[0].reason.kind, 'similar')
  // One earlier payment is not enough, so the known-shop list decides.
  const one = [pay('NETTO AARHUS', -100, 'Fun'), pay('Dankort-nota NETTO VIBY 7488', -40)]
  const [g] = suggestCategories(one, { categories })
  assert.deepEqual([g.category, g.reason.kind], ['Groceries', 'known'])
})

test('known shops only suggest categories you have, for the right direction', () => {
  const list = [pay('Spotify AB', -109), pay('NETTO refund', 50), pay('DSB billet', -60)]
  const showsFor = (name, dir) => !(name === 'Groceries' && dir === 'in')
  const got = suggestCategories(list, { categories, showsFor })
  assert.deepEqual(got.map((g) => g.category), ['Transport']) // no Subscriptions category; Groceries is money out only
})

test('the bank text counts, and a no is remembered', () => {
  const list = [pay('Card payment', -60, UNSORTED, { bankText: 'Visa køb REJSEKORT' }), pay('Card payment', -30, UNSORTED, { bankText: 'Visa køb REJSEKORT' })]
  const [g] = suggestCategories(list, { categories })
  assert.equal(g.ids.length, 2)
  assert.equal(g.category, 'Transport')
  assert.deepEqual(suggestCategories(list, { categories, dismissed: [g.key] }), [])
})

test('transfers and sorted payments get no suggestion', () => {
  const list = [pay('To Savings DSB', -100, null, { transferTo: 'save' }), pay('DSB', -60, 'Transport')]
  assert.deepEqual(suggestCategories(list, { categories }), [])
})
