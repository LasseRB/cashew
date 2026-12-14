import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addMonths, billsOverview, cleanBill, findPayment, parseKroner, regularBills } from '../src/lib/bills.js'

let n = 0
const pay = (date, name, amount, extra = {}) => ({ id: `p${n++}`, date, account: 'a', name, amount, category: 'Home', ...extra })

test('months move on with the day kept, or the month\'s last day', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(addMonths('2026-11-15', 3), '2027-02-15')
})

test('a monthly bill is found, with its next due date', () => {
  const list = [pay('2026-09-20', 'Student loan', -1850), pay('2026-10-21', 'Student loan', -1850), pay('2026-11-20', 'Student loan', -1850)]
  const [bill] = regularBills(list, { asOf: '2026-11-30' })
  assert.equal(bill.every, 1)
  assert.equal(bill.due, '2026-12-20')
  assert.equal(bill.amount, 1850)
  assert.equal(bill.status, 'later')
})

test('a bill whose day passed with no payment is late', () => {
  const list = [pay('2026-08-20', 'Loan', -1850), pay('2026-09-20', 'Loan', -1850), pay('2026-10-20', 'Loan', -1850)]
  const [bill] = regularBills(list, { asOf: '2026-11-30' })
  assert.equal(bill.status, 'late')
  assert.equal(bill.days, 10)
  // Paid another way: the next one is due in December.
  const [next] = regularBills(list, { asOf: '2026-11-30', handled: ['a|Loan|2026-11-20'] })
  assert.equal(next.due, '2026-12-20')
  assert.equal(next.status, 'later')
  // Late by more than 40 days: it most likely stopped.
  assert.equal(regularBills(list, { asOf: '2027-01-05' }).length, 0)
})

test('quarterly bills count, shops and one-offs do not', () => {
  const list = [
    pay('2026-02-03', 'Car insurance', -1200), pay('2026-05-03', 'Car insurance', -1200), pay('2026-08-04', 'Car insurance', -1260),
    // Several a month: a shop.
    pay('2026-09-03', 'Netto', -200), pay('2026-09-10', 'Netto', -150), pay('2026-10-03', 'Netto', -180), pay('2026-11-03', 'Netto', -210),
    // Everyday spending, even once a month.
    pay('2026-09-14', 'Noodle House', -240, { category: 'Eating out' }), pay('2026-10-14', 'Noodle House', -240, { category: 'Eating out' }), pay('2026-11-14', 'Noodle House', -240, { category: 'Eating out' }),
    // Amounts too far apart.
    pay('2026-09-17', 'Cinema', -120), pay('2026-10-17', 'Cinema', -260), pay('2026-11-17', 'Cinema', -190),
    // Moves between your accounts.
    pay('2026-09-01', 'To Savings', -3000, { transferTo: 'b' }), pay('2026-10-01', 'To Savings', -3000, { transferTo: 'b' }), pay('2026-11-01', 'To Savings', -3000, { transferTo: 'b' }),
  ]
  const bills = regularBills(list, { asOf: '2026-09-30' })
  assert.deepEqual(bills.map((b) => [b.name, b.every, b.due]), [['Car insurance', 3, '2026-11-04']])
  assert.equal(regularBills(list, { asOf: '2026-09-30', notBills: ['a|Car insurance'] }).length, 0)
})

test('a payment the bank has planned is shown as scheduled', () => {
  const list = [pay('2026-09-01', 'Rent', -9200), pay('2026-10-01', 'Rent', -9200), pay('2026-11-01', 'Rent', -9200)]
  const [bill] = regularBills(list, { asOf: '2026-11-30', scheduled: [{ date: '2026-12-02', account: 'a', name: 'Rent', amount: -9300 }] })
  assert.equal(bill.status, 'scheduled')
  assert.equal(bill.due, '2026-12-02')
  assert.equal(bill.amount, 9300)
})

test('a bill you added is paid by a payment of the same amount, the company\'s first', () => {
  const bill = { name: 'Ørsted A/S', amount: 1234.5, due: '2026-12-10', addedOn: '2026-12-01', account: null, notIds: [] }
  const list = [
    pay('2026-12-05', 'Someone else', -1234.5),
    pay('2026-12-08', 'ØRSTED SALG', -1234.5, { account: 'b' }),
    pay('2026-12-08', 'Netto', -99),
    pay('2026-09-08', 'Ørsted', -1234.5), // long before
  ]
  assert.equal(findPayment(bill, list).name, 'ØRSTED SALG')
  // Not that one: the next best.
  assert.equal(findPayment({ ...bill, notIds: [list[1].id] }, list).name, 'Someone else')
})

test('the overview sorts bills by what needs doing', () => {
  const list = [
    pay('2026-09-20', 'Loan', -1850), pay('2026-10-20', 'Loan', -1850), // November's is missing
    pay('2026-08-20', 'Loan', -1850),
    pay('2026-12-03', 'Water company', -600),
  ]
  const added = [
    { id: 'b1', name: 'Water company', amount: 600, due: '2026-12-05', addedOn: '2026-11-28', account: null },
    { id: 'b2', name: 'Dentist', amount: 450, due: '2026-12-10', addedOn: '2026-12-01', account: 'a' },
    { id: 'b3', name: 'Parking fine', amount: 510, due: '2026-12-01', addedOn: '2026-11-20', account: null },
    { id: 'b4', name: 'Tax', amount: 300, due: '2026-12-30', addedOn: '2026-12-01', account: 'other' },
    { id: 'b5', name: 'Car tax', amount: 1600, due: '2027-07-01', addedOn: '2026-12-01', account: null },
  ]
  const o = billsOverview({ transactions: list, asOf: '2026-12-04', today: '2026-12-06', added })
  assert.deepEqual(o.attention.map((b) => b.name), ['Loan', 'Parking fine'])
  assert.deepEqual(o.coming.map((b) => [b.name, b.status]), [['Dentist', 'soon'], ['Tax', 'later']])
  // More than a month away: further ahead.
  assert.deepEqual(o.ahead.map((b) => b.name), ['Car tax'])
  assert.deepEqual(o.paid.map((b) => [b.name, b.paidOn]), [['Water company', '2026-12-03']])
  assert.equal(o.regular, 1)
  // On account "a": bills for other accounts are left out; ones with no account stay.
  const a = billsOverview({ transactions: list, asOf: '2026-12-04', today: '2026-12-06', added, account: 'a' })
  assert.deepEqual(a.coming.map((b) => b.name), ['Dentist'])
})

test('typed amounts and bills are read the Danish way', () => {
  assert.equal(parseKroner('1.234,50'), 1234.5)
  assert.equal(parseKroner('1.234'), 1234)
  assert.equal(parseKroner('1234.5 kr'), 1234.5)
  assert.equal(parseKroner('1 250'), 1250)
  assert.ok(Number.isNaN(parseKroner('abc')))
  const ok = cleanBill({ name: '  Ørsted ', amount: '612', due: '2026-12-20', account: 'a' }, { today: '2026-12-14', accounts: ['a'] })
  assert.deepEqual(ok.bill, { name: 'Ørsted', amount: 612, due: '2026-12-20', account: 'a', note: '', addedOn: '2026-12-14', paidOn: null, notIds: [] })
  assert.match(cleanBill({ name: 'X', amount: '0', due: '2026-12-20' }, { today: '2026-12-14' }).error, /amount/)
  assert.match(cleanBill({ name: 'X', amount: '10', due: '' }, { today: '2026-12-14' }).error, /date/)
})

test('a utility\'s next amount is marked as one that may differ', () => {
  const list = [pay('2024-09-04', 'BS HOFOR A/S', -489.63), pay('2025-09-04', 'BS HOFOR A/S', -489.63)]
  const [bill] = regularBills(list, { asOf: '2026-12-14' })
  assert.equal(bill.every, 12)
  assert.equal(bill.status, 'late')
  assert.equal(bill.varies, true)
  const [rent] = regularBills([pay('2026-09-01', 'Rent', -9200), pay('2026-10-01', 'Rent', -9200), pay('2026-11-01', 'Rent', -9200)], { asOf: '2026-11-30' })
  assert.equal(rent.varies, false)
})

test('a payment for a different amount still pays the round, and the pattern stays', () => {
  const hofor = [pay('2024-09-04', 'BS HOFOR A/S', -489.63), pay('2025-09-04', 'BS HOFOR A/S', -489.63)]
  const settled = [...hofor, pay('2026-11-03', 'BS HOFOR A/S', -3664.38)]
  const [bill] = regularBills(settled, { asOf: '2026-12-14' })
  assert.equal(bill.round, '2027-09-04')
  assert.equal(bill.status, 'later')
  assert.equal(bill.lastPaid.amount, 3664.38)
  // Paid by hand under another name (no "BS"): that counts too.
  const [other] = regularBills([...hofor, pay('2026-11-04', 'HOFOR', -3664.38)], { asOf: '2026-12-14' })
  assert.equal(other.round, '2027-09-04')
  // A price rise on a monthly bill: the new price is the one expected.
  const netflix = [pay('2026-08-15', 'Netflix', -129), pay('2026-09-15', 'Netflix', -129), pay('2026-10-15', 'Netflix', -129), pay('2026-11-15', 'Netflix', -199)]
  const [nf] = regularBills(netflix, { asOf: '2026-11-30' })
  assert.equal(nf.due, '2026-12-15')
  assert.equal(nf.amount, 199)
})

test('the real bill\'s amount and date replace the guess until it is paid', () => {
  const hofor = [pay('2024-09-04', 'BS HOFOR A/S', -489.63), pay('2025-09-04', 'BS HOFOR A/S', -489.63)]
  const fixes = { 'a|BS HOFOR A/S|2026-09-04': { amount: 3664.38, due: '2026-11-04' } }
  const [bill] = regularBills(hofor, { asOf: '2026-12-14', fixes })
  assert.deepEqual([bill.amount, bill.due, bill.round, bill.fixed, bill.varies, bill.status], [3664.38, '2026-11-04', '2026-09-04', true, false, 'late'])
  // Paid, under any name, for that amount: on to next year's.
  const [paid] = regularBills([...hofor, pay('2026-12-10', 'Betaling FIK 71', -3664.38)], { asOf: '2026-12-14', fixes })
  assert.equal(paid.round, '2027-09-04')
  assert.equal(paid.fixed, false)
  // Updated from the real bill, it stays even when long overdue.
  assert.equal(regularBills(hofor, { asOf: '2027-08-01', fixes }).length, 1)
})

test('a bill you stopped stays away until you pay it again', () => {
  const list = [pay('2026-09-12', 'Spotify', -109), pay('2026-10-12', 'Spotify', -109), pay('2026-11-12', 'Spotify', -109)]
  assert.equal(regularBills(list, { asOf: '2026-11-30', stopped: { 'a|Spotify': '2026-11-12' } }).length, 0)
  // One payment again is not regular yet; three months in a row are.
  const once = [...list, pay('2027-03-12', 'Spotify', -119)]
  assert.equal(regularBills(once, { asOf: '2027-03-20', stopped: { 'a|Spotify': '2026-11-12' } }).length, 0)
  const again = [...once, pay('2027-04-12', 'Spotify', -119), pay('2027-05-12', 'Spotify', -119)]
  const [bill] = regularBills(again, { asOf: '2027-05-20', stopped: { 'a|Spotify': '2026-11-12' } })
  assert.equal(bill.due, '2027-06-12')
})

test('a shared bank word like "Forretning" does not make two shops the same company', () => {
  const list = [
    pay('2026-09-03', 'Forretning: Dropbox', -89), pay('2026-10-03', 'Forretning: Dropbox', -89), pay('2026-11-03', 'Forretning: Dropbox', -89),
    pay('2026-12-02', 'Forretning: SP WESTWING', -649),
  ]
  const [bill] = regularBills(list, { asOf: '2026-12-14' })
  assert.equal(bill.name, 'Forretning: Dropbox')
  assert.equal(bill.lastPaid.date, '2026-11-03') // not the Westwing payment
  assert.equal(bill.due, '2026-12-03')
})

test('a bill lists the payments it was found from, newest first', () => {
  const hofor = [pay('2024-09-04', 'BS HOFOR A/S', -489.63), pay('2025-09-04', 'BS HOFOR A/S', -489.63)]
  const late = pay('2026-11-04', 'HOFOR', -3664.38)
  const [bill] = regularBills([...hofor, late], { asOf: '2026-12-14' })
  assert.deepEqual(bill.payments, [late.id, hofor[1].id, hofor[0].id])
})
