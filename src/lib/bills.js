// Bills (the Bills page, BillsView.vue): bills you pay regularly, found in your payments,
// and bills you add yourself (for example from your digital post). Pure logic: no Vue
// and no browser APIs, so it can be tested with plain Node.

// Categories of everyday spending: a shop you visit every month is not a bill.
const SPENDING = new Set(['Groceries', 'Eating out', 'Fun', 'Shopping'])
// How often a regular bill comes (in months), and how many payments in a row it takes
// before we call it regular.
const NEEDED = [[1, 3], [3, 3], [6, 2], [12, 2]]
// Days after its usual day before a regular bill counts as late.
export const GRACE = 3
// Days ahead that count as "soon".
export const SOON = 7
// Days ahead that count as "coming up" on the Bills page; later ones are "further ahead".
export const AHEAD = 31

const asDate = (iso) => new Date(`${iso}T12:00:00Z`)
const iso = (d) => d.toISOString().slice(0, 10)
export const daysBetween = (a, b) => Math.round((asDate(b) - asDate(a)) / 86400000)
export const addDays = (day, n) => {
  const d = asDate(day)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}
const monthIndex = (day) => +day.slice(0, 4) * 12 + +day.slice(5, 7) - 1
const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
// The same day `n` months later, or the month's last day if it is shorter.
export function addMonths(day, n) {
  const i = monthIndex(day) + n
  const y = Math.floor(i / 12)
  const m = i % 12
  const d = Math.min(+day.slice(8, 10), daysIn(y, m))
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export const billKey = (t) => `${t.account}|${t.name}`
const isBillLike = (t) => !t.transferTo && t.amount < 0

// Water, heating, power and gas: they bill on account and then settle up, so the next
// amount and date often differ from the last ones.
const UTILITY = /hofor|ørsted|orsted|norlys|andel|radius|evida|nrgi|ewii|verdo|seas|forsyning|vandværk|fjernvarme|varmeværk|energi|elselskab|naturgas|electricity|heating|water\b/i
// Words too common to tell one company from another: the bank's own words in front of a
// name ("Forretning: Dropbox", "Dankort-nota …") and general ones. Words found in three or
// more different payee names count as common too (see regularBills).
const COMMON = new Set([
  'forretning', 'kortkøb', 'købt', 'nota', 'dankort', 'visa', 'mastercard', 'mobilepay', 'card', 'betaling', 'betalingsservice',
  'overførsel', 'indbetaling', 'udbetaling', 'aftale', 'abonnement', 'online', 'shop', 'store', 'butik',
  'energi', 'forsyning', 'service', 'danmark', 'denmark', 'kommune', 'holding',
])

// Bills you pay regularly: the same name from the same account, once every 1, 3, 6 or 12
// months, on about the same day (within 5 days) and for about the same amount (the biggest
// at most 1.5 times the smallest, as electricity and the like change with the season).
// Up to two newer payments that break the pattern (a settlement, a new price) each pay
// one round, and the bill keeps its pattern.
// `asOf` is the newest day in your bank's data. Each bill says when the next one is due
// and whether it is late (its day passed by more than GRACE days with no payment).
// A late round is also paid by a payment from 15 days before its due date to a name that
// shares a distinctive word (BS HOFOR A/S and HOFOR), or, once you typed in the real bill,
// by one of that amount (within 1 kr).
// A bill late by more than an interval (or 40 days for monthly ones) is left out: it
// most likely stopped, like a subscription you cancelled. One you updated from the real
// bill stays.
// `stopped` are { key: date } for bills you stopped (cancelled, ended): only payments after
// that date count, so one comes back only once you pay it regularly again.
// `scheduled` are payments the bank already plans; `handled` are "key|round" marks for
// bills you paid another way; `fixes` are { "key|round": { amount, due } } from the real
// bill; `notBills` are keys you said are not bills. A round is the due date we guessed,
// which these marks hang on.
export function regularBills(transactions, { asOf, scheduled = [], handled = [], fixes = {}, notBills = [], stopped = {} }) {
  const skip = new Set(notBills)
  const done = new Set(handled)
  const groups = new Map()
  const pool = transactions.filter((t) => isBillLike(t) && !t.planned && t.date <= asOf)
  // Words in three or more different payee names say nothing about which company it is.
  const names = new Map()
  for (const name of new Set(pool.map((t) => t.name))) for (const w of new Set(words4(name))) names.set(w, (names.get(w) ?? 0) + 1)
  const common = new Set([...names].filter(([, n]) => n >= 3).map(([w]) => w))
  for (const t of pool) {
    if (SPENDING.has(t.category)) continue
    const key = billKey(t)
    if (skip.has(key)) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }
  const result = []
  for (let [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date))
    // Stopped: only payments since then count, so it comes back like a new bill.
    if (stopped[key]) list = list.filter((t) => t.date > stopped[key])
    if (!list.length) continue
    const found = pattern(list)
    if (!found) continue
    const { every, base, extra } = found
    let last = base.at(-1)
    let round = addMonths(last.date, every)
    // Newer payments that broke the pattern each pay one round.
    for (const t of extra) {
      last = t
      round = addMonths(round, every)
    }
    const used = new Set(list.map((t) => t.id))
    const paidBy = [...list] // every payment for it, for its details panel
    for (;;) {
      if (done.has(`${key}|${round}`)) {
        round = addMonths(round, every)
        continue
      }
      // Paid under another name, or for the amount on the real bill.
      const fix = fixes[`${key}|${round}`]
      const elsewhere = pool.find((t) => !used.has(t.id) && t.date >= addDays(fix?.due && fix.due < round ? fix.due : round, -15) &&
        ((fix && Math.abs(-t.amount - fix.amount) <= 1) || sharesName(last.name, t, common)))
      if (!elsewhere) break
      used.add(elsewhere.id)
      paidBy.push(elsewhere)
      last = elsewhere
      round = addMonths(round, every)
    }
    const fix = fixes[`${key}|${round}`] ?? null
    const planned = !fix && scheduled.find((s) => billKey(s) === key && isBillLike(s) && Math.abs(daysBetween(round, s.date)) <= 10)
    const due = fix?.due ?? (planned ? planned.date : round)
    const late = daysBetween(due, asOf)
    if (!planned && !fix && late > (every === 1 ? 40 : every * 30)) continue
    const sizes = list.map((t) => -t.amount)
    result.push({
      kind: 'regular',
      id: key,
      name: list.at(-1).name,
      account: list.at(-1).account,
      category: list.at(-1).category,
      amount: fix ? fix.amount : planned ? -planned.amount : -last.amount,
      every,
      round,
      due,
      lastPaid: { id: last.id, date: last.date, amount: -last.amount },
      payments: paidBy.sort((a, b) => b.date.localeCompare(a.date)).map((t) => t.id), // newest first
      scheduled: Boolean(planned),
      fixed: Boolean(fix),
      // The next amount may well differ: a utility, or amounts that moved by more than 10%.
      varies: !fix && (UTILITY.test(list.at(-1).name) || extra.length > 0 || Math.max(...sizes) > Math.min(...sizes) * 1.1),
      status: planned ? 'scheduled' : late > GRACE ? 'late' : -late <= SOON ? 'soon' : 'later',
      days: late, // days past due (negative: days left)
    })
  }
  return result
}

// The pattern in a payee's payments: { every, base, extra }, where `base` follows it and
// `extra` are up to two newer payments that don't. More than one payment a month (among
// those that follow it) is a shop, not a bill.
function pattern(list) {
  for (let k = 0; k <= 2 && list.length - k >= 2; k++) {
    const base = list.slice(0, list.length - k)
    if (new Set(base.map((t) => monthIndex(t.date))).size !== base.length) continue
    const every = howOften(base)
    if (every) return { every, base, extra: list.slice(list.length - k) }
  }
  return null
}

const words4 = (text) => String(text).toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []
const distinct = (text, common) => words4(text).filter((w) => !COMMON.has(w) && !common.has(w) && !/^\d+$/.test(w))
// Whether a payment is to the same company under another name: it shares a word of four
// letters or more that isn't a common one (nor a number).
function sharesName(name, t, common = new Set()) {
  if (t.name === name) return false
  const theirs = new Set(distinct(`${t.name} ${t.bankText ?? ''}`, common))
  return distinct(name, common).some((w) => theirs.has(w))
}

// How often the latest payments came, in months, or null when they don't follow a pattern.
function howOften(list) {
  for (const [every, count] of NEEDED) {
    if (list.length < count) continue
    const recent = list.slice(-count)
    const gaps = recent.slice(1).map((t, i) => monthIndex(t.date) - monthIndex(recent[i].date))
    if (!gaps.every((g) => g === every)) continue
    // Days past the 28th count as the 28th, so the end of a short month still matches.
    const days = recent.map((t) => Math.min(+t.date.slice(8, 10), 28))
    if (Math.max(...days) - Math.min(...days) > 5) continue
    const sizes = recent.map((t) => -t.amount)
    if (Math.max(...sizes) > Math.min(...sizes) * 1.5) continue
    return every
  }
  return null
}

const words = (text) => String(text ?? '').toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []
// Whether a payment's text mentions the company on a bill (any word of three letters or more).
export function sameCompany(bill, t) {
  const text = `${t.name} ${t.bankText ?? ''}`.toLowerCase()
  return words(bill.name).some((w) => text.includes(w))
}

// The payment that paid a bill you added: the same amount (within 1 kr), from at most 30
// days before you added it or its due date, and not one you said it isn't. One that
// names the company comes first, then one from the account you chose, then the one
// closest to the due date. `taken` holds payments already matched to another bill.
export function findPayment(bill, transactions, taken = new Set()) {
  const from = addDays(bill.addedOn && bill.addedOn < bill.due ? bill.addedOn : bill.due, -30)
  const until = addDays(bill.due, 90)
  const not = new Set(bill.notIds ?? [])
  const rank = (t) => [sameCompany(bill, t) ? 0 : 1, bill.account && t.account !== bill.account ? 1 : 0, Math.abs(daysBetween(bill.due, t.date))]
  const byRank = (a, b) => {
    const x = rank(a)
    const y = rank(b)
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
  }
  return transactions
    .filter((t) => isBillLike(t) && Math.abs(-t.amount - bill.amount) <= 1 && t.date >= from && t.date <= until && !not.has(t.id) && !taken.has(t.id))
    .sort(byRank)[0] ?? null
}

// Where a bill you added stands. `today` is today's date in your time zone.
//   paid       you marked it paid, or a payment for it is in your bank's data
//   scheduled  a payment for it is planned by the bank (dated after today)
//   late       its due date has passed
//   soon       due within SOON days
//   later      due after that
export function addedBillState(bill, transactions, today, taken = new Set()) {
  const base = { kind: 'added', ...bill, payments: [] }
  if (bill.paidOn) return { ...base, status: 'paid', paidOn: bill.paidOn, payment: null }
  const payment = findPayment(bill, transactions, taken)
  if (payment) {
    taken.add(payment.id)
    base.payments = [payment.id]
    if (payment.planned || payment.date > today) return { ...base, status: 'scheduled', payment }
    return { ...base, status: 'paid', paidOn: payment.date, payment }
  }
  const days = daysBetween(bill.due, today)
  return { ...base, status: days > 0 ? 'late' : -days <= SOON ? 'soon' : 'later', days, payment: null }
}

// Everything the Bills page shows, for one account (or 'all'):
//   attention  late bills, oldest first
//   coming     the rest due within AHEAD days of today, by due date (scheduled ones too)
//   ahead      the rest due after that, by due date
//   paid       bills you added that were paid in the last 45 days, newest first
//   regular    how many regular bills were found
// Bills you added with no account show on every account.
export function billsOverview({ transactions, scheduled = [], asOf, today, added = [], handled = [], fixes = {}, notBills = [], stopped = {}, account = 'all' }) {
  const regular = regularBills(transactions, { asOf, scheduled: [...scheduled, ...transactions.filter((t) => t.planned)], handled, fixes, notBills, stopped })
  const taken = new Set()
  const mine = [...added]
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((b) => addedBillState(b, transactions, today, taken))
  const onAccount = (b) => account === 'all' || (b.payment?.account ?? b.account ?? account) === account
  const all = [...regular, ...mine].filter(onAccount)
  const byDue = (a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name)
  const since = addDays(today, -45)
  const horizon = addDays(today, AHEAD)
  const upcoming = all.filter((b) => ['soon', 'later', 'scheduled'].includes(b.status)).sort(byDue)
  return {
    attention: all.filter((b) => b.status === 'late').sort(byDue),
    coming: upcoming.filter((b) => b.due <= horizon),
    ahead: upcoming.filter((b) => b.due > horizon),
    paid: all.filter((b) => b.status === 'paid' && b.paidOn >= since).sort((a, b) => b.paidOn.localeCompare(a.paidOn)),
    regular: regular.filter(onAccount).length,
  }
}

// A bill typed in by you, checked and tidied. Returns { bill } or { error } (plain words).
// Amounts like "1.234,50", "1234.5" and "1 234 kr" are read as kroner.
export function cleanBill(input, { today, accounts = [] }) {
  const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!name) return { error: 'Please write who the bill is from.' }
  const amount = parseKroner(input.amount)
  if (!(amount > 0)) return { error: 'Please write the amount, for example 1250 or 1.250,50.' }
  const due = String(input.due ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(asDate(due).getTime())) return { error: 'Please pick the date it must be paid by.' }
  const account = accounts.includes(input.account) ? input.account : null
  const note = String(input.note ?? '').trim().slice(0, 500)
  return { bill: { name, amount, due, account, note, addedOn: input.addedOn ?? today, paidOn: null, notIds: input.notIds ?? [] } }
}

export function parseKroner(text) {
  let s = String(text ?? '').replace(/kr\.?|dkk/gi, '').replace(/\s/g, '')
  if (!/^\d[\d.,]*$/.test(s)) return NaN
  // Danish style: dots between thousands, a comma before øre. With only dots, a dot with
  // one or two digits after it is the decimal point (1234.5), otherwise thousands (1.234).
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (!/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}
