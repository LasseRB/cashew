import test from 'node:test'
import assert from 'node:assert/strict'
import { accountInfo, accountKey, accountName, cardDigits, cleanName, formatNumber, keepHistory, paymentMethod, pickBalance, statusSummary, toAppData, toTransactions } from '../server/map.js'
import { UNSORTED } from '../src/lib/finance.js'

const tx = (over) => ({
  transaction_amount: { currency: 'DKK', amount: '100.00' },
  credit_debit_indicator: 'DBIT',
  status: 'BOOK',
  booking_date: '2026-11-03',
  ...over,
})

test('money out is negative, money in positive, decimals kept to øre', () => {
  const [out, inn] = toTransactions(
    [tx({ entry_reference: 'a', transaction_amount: { amount: '12.345' }, creditor: { name: 'Shop' } }),
     tx({ entry_reference: 'b', credit_debit_indicator: 'CRDT', debtor: { name: 'Employer' } })],
    'acc',
  )
  assert.equal(out.amount, -12.35)
  assert.equal(out.name, 'Shop')
  assert.equal(out.category, UNSORTED)
  assert.equal(inn.amount, 100)
  assert.equal(inn.name, 'Employer')
})

test('ids are stable and unique even without a bank reference', () => {
  const raw = [tx({ remittance_information: ['Coffee'] }), tx({ remittance_information: ['Coffee'] })]
  const first = toTransactions(raw, 'acc').map((t) => t.id)
  const again = toTransactions(raw, 'acc').map((t) => t.id)
  assert.deepEqual(first, again)
  assert.notEqual(first[0], first[1])
  assert.equal(toTransactions([tx({ entry_reference: 'r1' })], 'acc')[0].id, 'acc:r1')
})

test('account ids use the IBAN, not the per-connection uid', () => {
  assert.equal(accountKey({ uid: 'u1', account_id: { iban: 'DK1' } }), 'DK1')
  assert.equal(accountKey({ uid: 'u1', account_id: {} }), 'u1')
})

test('available balance is preferred and signs follow the amount', () => {
  const b = (type, amount) => ({ balance_type: type, balance_amount: { amount } })
  assert.equal(pickBalance([b('CLBD', '10'), b('CLAV', '12.5')]), 12.5)
  assert.equal(pickBalance([b('OTHR', '-40')]), -40)
  assert.equal(pickBalance([]), 0)
})

test('payments between your own accounts become transfers', () => {
  const data = toAppData(
    [
      { id: 'DK1', iban: 'DK1', name: 'Everyday', balances: [], transactions: [
        tx({ entry_reference: '1', creditor_account: { iban: 'DK2' }, creditor: { name: 'Me' } }),
        tx({ entry_reference: '2', transaction_amount: { amount: '50' }, creditor: { name: 'Overførsel til opsparing' } }),
        tx({ entry_reference: '3', transaction_amount: { amount: '75' }, creditor: { name: 'Shop' } }),
      ] },
      { id: 'DK2', iban: 'DK2', name: 'Savings', balances: [], transactions: [
        tx({ entry_reference: '4', credit_debit_indicator: 'CRDT', debtor_account: { iban: 'DK1' } }),
        tx({ entry_reference: '5', credit_debit_indicator: 'CRDT', transaction_amount: { amount: '50' } }),
      ] },
    ],
    '2026-11-30',
  )
  const byId = Object.fromEntries(data.transactions.map((t) => [t.id, t]))
  assert.equal(byId['DK1:1'].transferTo, 'DK2')
  assert.equal(byId['DK2:4'].transferTo, 'DK1')
  assert.equal(byId['DK1:2'].transferTo, 'DK2') // matched by amount and date
  assert.equal(byId['DK2:5'].transferTo, 'DK1')
  assert.equal(byId['DK1:3'].transferTo, undefined)
  assert.equal(byId['DK1:1'].category, null)
  assert.deepEqual(data.scheduled, [])
  assert.equal('iban' in data.accounts[0], false)
})

test('same amount on the same day is not a transfer without transfer words or account numbers', () => {
  const data = toAppData(
    [
      { id: 'DK1', iban: 'DK5020001544118028', name: 'A', balances: [], transactions: [
        tx({ entry_reference: '1', transaction_amount: { amount: '12' }, creditor: { name: 'Gebyr udland 3722200011GEB' } }),
        tx({ entry_reference: '2', transaction_amount: { amount: '500' }, remittance_information: ['Til 1544117544'] }),
      ] },
      { id: 'DK2', iban: 'DK5020001544117544', name: 'B', balances: [], transactions: [
        tx({ entry_reference: '3', credit_debit_indicator: 'CRDT', transaction_amount: { amount: '12' } }),
      ] },
    ],
    '2026-11-30',
  )
  const byId = Object.fromEntries(data.transactions.map((t) => [t.id, t]))
  assert.equal(byId['DK1:1'].transferTo, undefined)
  assert.equal(byId['DK2:3'].transferTo, undefined)
  assert.equal(byId['DK1:2'].transferTo, 'DK2') // own account number in the text
})

test('a transfer to an account that is not yours is never paired by amount', () => {
  const data = toAppData(
    [
      { id: 'DK1', iban: 'DK5020001544118028', name: 'A', balances: [], transactions: [
        tx({ entry_reference: '1', transaction_amount: { amount: '74.7' }, remittance_information: ['Overførsel, konto nr. 1545437127'] }),
      ] },
      { id: 'DK2', iban: 'DK5020001544117544', name: 'B', balances: [], transactions: [
        tx({ entry_reference: '2', credit_debit_indicator: 'CRDT', transaction_amount: { amount: '74.7' }, debtor: { name: 'Cafe' } }),
      ] },
    ],
    '2026-11-30',
  )
  assert.equal(data.transactions.filter((t) => t.transferTo).length, 0)
})

test('bank texts become stable, readable names', () => {
  assert.equal(cleanName('Visa køb 90.00 MURRES CAFE STOCKHOLM Den 04.06'), 'MURRES CAFE STOCKHOLM')
  assert.equal(cleanName('Dankort-nota Netto Slocher 7488'), 'Netto Slocher')
  assert.equal(cleanName('MobilePay: Sanne Sondersen 1670018411450212'), 'MobilePay: Sanne Sondersen')
  assert.equal(cleanName('Gebyr udland 3722200011GEB'), 'Gebyr udland')
  assert.equal(cleanName('Bgs Konsulentfirmaet Fup &amp; Fidus A/S'), 'Bgs Konsulentfirmaet Fup & Fidus A/S')
  assert.equal(cleanName('Overførsel, konto nr. 1545437127'), 'Overførsel, konto nr. 1545437127')
  assert.equal(cleanName('Bgs Members fee 2019'), 'Bgs Members fee 2019')
  assert.equal(cleanName('4412345678'), '4412345678')
  assert.equal(cleanName('DK-NOTAC5191 365 VALBY'), '365 VALBY')
  assert.equal(cleanName('DK-NOTA 365 VALBY'), '365 VALBY')
})

test('accounts are named by product and keep their number separately', () => {
  assert.equal(accountName({ name: 'Anders Madsen', product: 'Grundkonto' }), 'Grundkonto')
  const data = toAppData(
    [
      { id: 'a', iban: 'DK3420301544119878', name: 'Superløn', balances: [], transactions: [] },
      { id: 'b', iban: 'DK3420301544110337', name: 'Superløn', balances: [], transactions: [] },
      { id: 'c', name: 'Opsparing', balances: [], transactions: [] },
    ],
    '2026-11-30',
  )
  assert.deepEqual(data.accounts.map((a) => [a.name, a.number]), [['Superløn', '2030 1544119878'], ['Superløn', '2030 1544110337'], ['Opsparing', undefined]])
})

test('account numbers are shown the way people know them', () => {
  assert.equal(formatNumber('DK3420301544119878'), '2030 1544119878')
  assert.equal(formatNumber('FI2112345600000785'), 'FI21 1234 5600 0007 85')
  assert.equal(formatNumber(' DK34 2030 1544 1198 78 '), '2030 1544119878')
  assert.equal(formatNumber(undefined), '')
})

test('the bank\'s own wording is kept when it says more than the name', () => {
  const [card, plain] = toTransactions(
    [tx({ entry_reference: '1', remittance_information: ['Visa køb 90.00 MURRES CAFE STOCKHOLM Den 04.06'] }),
     tx({ entry_reference: '2', creditor: { name: 'Shop' } })],
    'acc',
  )
  assert.equal(card.name, 'MURRES CAFE STOCKHOLM')
  assert.equal(card.bankText, 'Visa køb 90.00 MURRES CAFE STOCKHOLM Den 04.06')
  assert.equal(plain.bankText, undefined)
})

test('saved history fills in before the downloaded span, the bank decides after it', () => {
  const t = (id, date, extra = {}) => ({ id: `a:${id}`, date, account: 'a', name: id, amount: -1, category: 'Needs sorting', ...extra })
  const data = { asOf: '2026-12-02', accounts: [{ id: 'a', name: 'A' }], transactions: [t('kept', '2026-01-05'), t('now', '2026-12-01', { pending: true })], scheduled: [] }
  const saved = {
    a: [t('old', '2024-07-01'), t('kept', '2026-01-05', { name: 'stale' }), t('gone', '2026-03-01'), t('halfway', '2024-08-01', { pending: true })],
    b: [t('other account', '2024-01-01')],
  }
  const { data: merged, history } = keepHistory(data, saved, { a: '2025-12-01' })
  assert.deepEqual(merged.transactions.map((x) => x.name), ['old', 'kept', 'now'])
  // Saved: the old payment and the booked fresh one (not the pending), other accounts untouched.
  assert.deepEqual(history.a.map((x) => x.name), ['old', 'kept'])
  assert.deepEqual(history.b, saved.b)
})

test('the payment method is read from the bank text', () => {
  assert.equal(paymentMethod('DK-NOTAC5191 365 VALBY'), 'Dankort')
  assert.equal(paymentMethod('Visa/Dankort køb 45.00 NETTO'), 'Visa/Dankort')
  assert.equal(paymentMethod('Visa køb 90.00 MURRES CAFE STOCKHOLM Den 04.06'), 'Visa')
  assert.equal(paymentMethod('MobilePay: Sanne Sondersen'), 'MobilePay')
  assert.equal(paymentMethod('Overførsel, konto nr. 1545437127'), undefined)
})

test('ids built from the name stay the same when names are tidied better', () => {
  const raw = [{ booking_date: '2026-11-02', credit_debit_indicator: 'DBIT', transaction_amount: { amount: '50.00' }, remittance_information: ['DK-NOTAC5191 365 VALBY'] }]
  const [t] = toTransactions(raw, 'acc')
  assert.equal(t.name, '365 VALBY')
  assert.equal(t.method, 'Dankort')
  // Built from the name as it was tidied before DK-NOTA texts were understood.
  assert.equal(t.id, 'acc:2026-11-02|-50|DK-NOTAC5191 365 VALBY|DK-NOTAC5191 365 VALBY|1')
})

test('pending only when the bank says so and has not given a booking date', () => {
  const [booked, dated, open] = toTransactions(
    [tx({ entry_reference: 'a' }),
     tx({ entry_reference: 'b', status: 'PDNG' }),
     tx({ entry_reference: 'c', status: 'PDNG', booking_date: undefined, value_date: '2026-11-04' })],
    'acc',
  )
  assert.equal(booked.pending, false)
  assert.equal(dated.pending, false)
  assert.equal(open.pending, true)
})

test('status summary counts statuses without payment details', () => {
  const summary = statusSummary([
    tx({ status: 'BOOK' }),
    tx({ status: 'PDNG', booking_date: '2026-11-01' }),
    tx({ status: 'PDNG', booking_date: undefined, value_date: '2026-11-05' }),
    tx({ status: undefined }),
  ])
  assert.deepEqual(summary, {
    total: 4,
    byStatus: { BOOK: 1, PDNG: 2, none: 1 },
    pendingWithBookingDate: 1,
    oldestPendingDate: '2026-11-01',
    newestPendingDate: '2026-11-05',
  })
})

test('account details keep what the bank filled in, in plain words', () => {
  assert.deepEqual(
    accountInfo({ cash_account_type: 'SVGS', product: 'Opsparing', currency: 'DKK', usage: 'PRIV', credit_limit: { amount: '5000.00', currency: 'DKK' }, details: ' Til  ferien ' }),
    { type: 'Savings account', product: 'Opsparing', currency: 'DKK', use: 'Private', creditLimit: 5000, about: 'Til ferien' },
  )
  assert.deepEqual(accountInfo({ cash_account_type: 'XXXX' }), {})
  const data = toAppData([{ id: 'DK1', name: 'A', balances: [], transactions: [], info: { type: 'Card account' } }], '2026-11-30')
  assert.deepEqual(data.accounts[0].info, { type: 'Card account' })
})

test('the last four card digits are read from masked card numbers only', () => {
  assert.equal(cardDigits('Visa køb XXXX XXXX XXXX 1234 NETTO'), '1234')
  assert.equal(cardDigits('****5678 Shop'), '5678')
  assert.equal(cardDigits('Kort nr. 9012 Netto'), '9012')
  assert.equal(cardDigits('CARD 3456 Amazon'), '3456')
  assert.equal(cardDigits('Dankort-nota Netto 7488'), undefined) // a shop's number, not a card
  assert.equal(cardDigits('Visa/Dankort 1234'), undefined)
  assert.equal(cardDigits('kort 1234,50'), undefined) // an amount
  const [t] = toTransactions([tx({ remittance_information: ['Visa køb ****4417 Netto'] })], 'DK1')
  assert.equal(t.card, '4417')
})
