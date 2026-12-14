// Made-up data. Nothing here comes from a real bank.
import { UNSORTED } from '../lib/finance.js'

const accounts = [
  { id: 'day', name: 'Everyday', number: '1234 0001234567', balance: 8450, info: { type: 'Current account', product: 'Lønkonto', currency: 'DKK', use: 'Private' } },
  { id: 'bill', name: 'Bills', number: '1234 0001234575', balance: 6120, info: { type: 'Current account', product: 'Budgetkonto', currency: 'DKK', use: 'Private' } },
  { id: 'save', name: 'Savings', number: '1234 0001234583', balance: 42300, info: { type: 'Savings account', product: 'Opsparingskonto', currency: 'DKK', use: 'Private' } },
  { id: 'home', name: 'Shared home', number: '1234 0001234591', balance: 3275, info: { type: 'Current account', product: 'Fælleskonto', currency: 'DKK', use: 'Private' } },
]

export function createDemoData() {
  const transactions = []
  let n = 0
  const add = (month, day, account, name, amount, category = UNSORTED, transferTo, method) => {
    const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    transactions.push({ id: `t${n++}`, date, account, name, amount, category, transferTo, ...(method ? { method } : {}) })
  }
  const nameOf = (id) => accounts.find((a) => a.id === id).name

  ;[9, 10, 11].forEach((m, i) => {
    const move = (day, from, to, amount) => {
      add(m, day, from, `To ${nameOf(to)}`, -amount, null, to)
      add(m, day, to, `From ${nameOf(from)}`, amount, null, from)
    }
    add(m, 1, 'day', 'Salary, Example Employer', 31500, 'Salary')
    move(1, 'day', 'bill', 13800)
    move(2, 'day', 'save', [3000, 2500, 2000][i])
    move(2, 'day', 'home', 3500)

    add(m, 1, 'bill', 'Rent', -9200, 'Home')
    add(m, 3, 'bill', 'Electricity', -[540, 610, 735][i], 'Home')
    add(m, 5, 'bill', 'Phone plan', -149, 'Subscriptions')
    add(m, 7, 'bill', 'Insurance', -612, 'Home')
    add(m, 12, 'bill', 'Spotify', -109, 'Subscriptions', undefined, 'Betalingsservice')
    add(m, 15, 'bill', 'Netflix', -129, 'Subscriptions', undefined, 'Visa')
    add(m, 18, 'bill', 'Fitness club', -299, 'Health')
    add(m, 20, 'bill', 'Student loan', -1850, 'Other')

    ;[[3, 412], [9, 287], [16, 534], [23, 365], [28, 198]].forEach(([d, v], k) =>
      add(m, d, 'day', 'Corner Supermarket', -(v + i * 23 + k), 'Groceries', undefined, 'Dankort'))
    ;[[5, 688], [19, 742]].forEach(([d, v]) => add(m, d, 'home', 'Big Basket Market', -(v + i * 31), 'Groceries'))
    add(m, 11, 'home', 'Home goods store', -[260, 845, 390][i], 'Shopping')
    ;[4, 13, 21, 27].forEach((d, k) => add(m, d, 'day', 'Bean There Café', -(48 + k * 9), 'Eating out', undefined, 'Visa/Dankort'))
    add(m, 14, 'day', 'Noodle House', -(236 + i * 40), 'Eating out')
    add(m, 6, 'day', 'Travel card top-up', -400, 'Transport')
    add(m, 17, 'day', 'Cinema tickets', -[190, 120, 260][i], 'Fun')
    add(m, 8, 'day', 'MobilePay A. Jensen', -(150 + i * 25), UNSORTED, undefined, 'MobilePay')
    add(m, 22, 'day', 'MobilePay A. Jensen', -90, UNSORTED, undefined, 'MobilePay')
    add(m, 24, 'day', 'CARD 4821 NORDWEB', -(329 + i * 60))
    add(m, 26, 'day', 'Pharmacy', -(87 + i * 14), 'Health')
  })
  add(11, 27, 'day', 'Black Friday webshop', -2199, 'Shopping')
  add(11, 25, 'day', 'Returned jacket', 499, 'Refunds')
  add(11, 29, 'day', 'MobilePay M. Holm', 240)
  add(10, 30, 'save', 'Interest', 112, 'Other income')
  // New payments not sorted yet, so the app has sorting suggestions to show.
  add(11, 30, 'day', 'Corner Supermarket', -318, UNSORTED, undefined, 'Dankort')
  add(11, 26, 'day', 'Dankort-nota BEAN THERE 2210', -57, UNSORTED, undefined, 'Dankort')
  add(11, 29, 'day', 'NETTO SLOCHER 7488', -146, UNSORTED, undefined, 'Dankort')
  add(11, 29, 'day', 'Visa køb DSB 30.11', -84, UNSORTED, undefined, 'Visa')
  add(11, 28, 'day', '365 VALBY', -92, UNSORTED, undefined, 'Dankort')

  // What a bank might report as already scheduled.
  const scheduled = [
    { date: '2026-12-01', account: 'bill', name: 'Rent', amount: -9200 },
    { date: '2026-12-03', account: 'bill', name: 'Electricity', amount: -760 },
    { date: '2026-12-07', account: 'bill', name: 'Insurance', amount: -612 },
  ]

  // Some banks show the card's last four digits in the text: a made-up Visa on Bills.
  // Everyday's Visa/Dankort has none, like most Danish banks; you can type them in Settings.
  const digits = { 'bill|Visa': '9021' }
  for (const t of transactions) if (digits[`${t.account}|${t.method}`]) t.card = digits[`${t.account}|${t.method}`]

  return { asOf: '2026-11-30', accounts: accounts.map((a) => ({ ...a })), transactions, scheduled }
}
