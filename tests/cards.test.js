import test from 'node:test'
import assert from 'node:assert/strict'
import { cardName, cardsByAccount } from '../src/lib/cards.js'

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
