import test from 'node:test'
import assert from 'node:assert/strict'
import { allCards, cardKey, cardName, cardsByAccount, withTypedDigits } from '../src/lib/cards.js'

const pay = (account, date, method, card, extra = {}) => ({ account, date, method, card, amount: -50, ...extra })

test('each account lists the cards that paid from it, newest use first', () => {
  const cards = cardsByAccount([
    pay('day', '2026-11-01', 'Visa/Dankort', '4417'),
    pay('day', '2026-11-20', 'Visa/Dankort', '4417'),
    pay('day', '2026-11-25', 'MobilePay'),
    pay('bill', '2026-11-15', 'Visa', '9021'),
    pay('bill', '2026-11-16', 'Betalingsservice'), // a direct debit, not a card
    pay('bill', '2026-11-17', 'Visa', '9021', { amount: 50 }), // a refund
    pay('day', '2026-11-18', 'Visa', '1111', { transferTo: 'bill' }),
  ])
  assert.deepEqual(cards.day, [
    { method: 'MobilePay', card: null, count: 1, last: '2026-11-25' },
    { method: 'Visa/Dankort', card: '4417', count: 2, last: '2026-11-20' },
  ])
  assert.deepEqual(cards.bill, [{ method: 'Visa', card: '9021', count: 1, last: '2026-11-15' }])
})

test('a payment without digits joins the one numbered card of its kind', () => {
  const one = cardsByAccount([pay('day', '2026-11-01', 'Visa', '4417'), pay('day', '2026-11-09', 'Visa')])
  assert.deepEqual(one.day, [{ method: 'Visa', card: '4417', count: 2, last: '2026-11-09' }])
  const two = cardsByAccount([pay('day', '2026-11-01', 'Visa', '4417'), pay('day', '2026-11-02', 'Visa', '5555'), pay('day', '2026-11-09', 'Visa')])
  assert.equal(two.day.length, 3) // can't tell which card it was
  assert.equal(cardName(two.day[1]), 'Visa ··5555')
  assert.equal(cardName(two.day[0]), 'Visa')
})

test('a Visa/Dankort takes in its Visa and Dankort payments', () => {
  const cards = cardsByAccount([
    pay('day', '2026-11-01', 'Visa/Dankort', '4417'),
    pay('day', '2026-11-05', 'Dankort'), // in a shop at home
    pay('day', '2026-11-09', 'Visa'), // online, no digits
    pay('day', '2026-11-10', 'Visa', '4417'), // online, with digits
    pay('bill', '2026-11-12', 'Dankort'), // another account: not this card
  ])
  assert.deepEqual(cards.day, [{ method: 'Visa/Dankort', card: '4417', count: 4, last: '2026-11-10' }])
  assert.deepEqual(cards.bill, [{ method: 'Dankort', card: null, count: 1, last: '2026-11-12' }])
  const two = cardsByAccount([pay('day', '2026-11-01', 'Visa/Dankort', '4417'), pay('day', '2026-11-02', 'Visa', '5555'), pay('day', '2026-11-09', 'Visa')])
  assert.equal(two.day.length, 3) // two Visa cards could have made it
})

test('with no numbered card, Dankort and Visa payments join the one Visa/Dankort', () => {
  const cards = cardsByAccount([
    pay('day', '2026-11-01', 'Visa/Dankort'),
    pay('day', '2026-11-05', 'Dankort'),
    pay('day', '2026-11-09', 'Visa'),
    pay('day', '2026-11-10', 'MobilePay'),
  ])
  assert.deepEqual(cards.day.map((c) => [c.method, c.count]), [['MobilePay', 1], ['Visa/Dankort', 3]])
})

test('digits you type show on cards the bank gives no number for', () => {
  const bank = cardsByAccount([
    pay('day', '2026-11-01', 'Dankort'),
    pay('day', '2026-11-02', 'MobilePay'),
    pay('bill', '2026-11-03', 'Visa', '9021'),
    pay('save', '2026-11-04', 'Dankort'),
  ])
  const typed = withTypedDigits(bank, { [cardKey('day', 'Dankort')]: '4417' })
  assert.deepEqual(typed.day.find((c) => c.method === 'Dankort'), { method: 'Dankort', card: '4417', count: 1, last: '2026-11-01', key: 'day|Dankort', typed: true })
  assert.equal(typed.day.find((c) => c.method === 'MobilePay').key, undefined) // a wallet has no number
  assert.equal(typed.bill[0].key, undefined) // the bank's own digits
  assert.equal(typed.save[0].card, null)
  // A card that later shows as Visa/Dankort keeps digits typed while it showed as Dankort.
  const later = withTypedDigits(cardsByAccount([pay('day', '2026-12-01', 'Visa/Dankort')]), { 'day|Dankort': '4417' })
  assert.equal(later.day[0].card, '4417')
})

test('all cards: numbered ones once, others one per account, wallets once', () => {
  const bank = withTypedDigits(cardsByAccount([
    pay('day', '2026-11-01', 'Dankort'),
    pay('save', '2026-11-02', 'Dankort'),
    pay('day', '2026-11-03', 'MobilePay'),
    pay('save', '2026-11-04', 'MobilePay'),
  ]), {})
  const rows = allCards([{ id: 'day', cards: bank.day }, { id: 'save', cards: bank.save }])
  assert.deepEqual(rows.map((r) => [r.method, r.accounts, r.keys]), [
    ['MobilePay', ['day', 'save'], []],
    ['Dankort', ['save'], ['save|Dankort']],
    ['Dankort', ['day'], ['day|Dankort']],
  ])
})
