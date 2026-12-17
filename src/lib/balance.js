// Your balance day by day, for the "Your money over time" chart on Statistics.
// Banks give today's balance and the payments, not old balances, so we count back:
// the balance at the end of a day is today's balance minus every payment after that day.
// That is only right as far back as we have every payment, so the line starts on the
// day of the first payment we have.
const asDate = (iso) => new Date(`${iso}T12:00:00Z`)
export function addDays(iso, n) {
  const d = asDate(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const daysBetween = (a, b) => Math.round((asDate(b) - asDate(a)) / 864e5)

// What happened before today, for one account or all of them. Planned payments
// (dated after today) are left out: they haven't touched the balance yet.
const past = (transactions, account, asOf) =>
  transactions.filter((t) => !t.planned && t.date <= asOf && (account === 'all' || t.account === account))

// { days: ['2026-09-01', ...], values: [balance at the end of each day] }, up to asOf.
// Moves between your own accounts cancel out on 'all', as both halves are there.
export function dailyBalances(transactions, { account, balance, asOf }) {
  const all = transactions.filter((t) => !t.planned && t.date <= asOf)
  const start = all.reduce((min, t) => (t.date < min ? t.date : min), asOf)
  const perDay = new Map()
  for (const t of past(transactions, account, asOf)) perDay.set(t.date, (perDay.get(t.date) ?? 0) + t.amount)
  const n = daysBetween(start, asOf) + 1
  const days = Array.from({ length: n }, (_, i) => addDays(start, i))
  const values = Array(n)
  let bal = balance
  for (let i = n - 1; i >= 0; i--) {
    values[i] = Math.round(bal * 100) / 100
    bal -= perDay.get(days[i]) ?? 0
  }
  return { days, values }
}

// The payments of each day, biggest first, for the chart's dots and labels. On 'all',
// moves between your own accounts are left out: they don't change what you have.
export function paymentsByDay(transactions, { account, asOf }) {
  const byDay = new Map()
  for (const t of past(transactions, account, asOf)) {
    if (account === 'all' && t.transferTo) continue
    if (!byDay.has(t.date)) byDay.set(t.date, [])
    byDay.get(t.date).push(t)
  }
  for (const list of byDay.values()) list.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  return byDay
}

// A month next to the month before, both from the 1st: `now` up to the last day we have,
// `before` all of it, or null when our payments don't reach back that far.
export function monthAgainstLast({ days, values }, month) {
  const pick = (m) => days.flatMap((d, i) => (d.startsWith(m) ? [values[i]] : []))
  const before = previousMonth(month)
  const now = pick(month)
  const last = pick(before)
  const full = last.length && days[0] <= `${before}-01`
  return { month, before, now, last: full ? last : null }
}
const previousMonth = (m) => {
  const d = asDate(`${m}-15`)
  d.setUTCMonth(d.getUTCMonth() - 1)
  return d.toISOString().slice(0, 7)
}

// Where the month may end if the rest goes like the rest of last month did.
export function monthEndGuess({ now, last }) {
  if (!now.length || !last) return null
  const day = Math.min(now.length, last.length) - 1
  return now.at(-1) + (last.at(-1) - last[day])
}

// Highest, lowest and average of a stretch of days, with the day of each extreme.
export function summary(days, values) {
  let hi = 0
  let lo = 0
  values.forEach((v, i) => {
    if (v > values[hi]) hi = i
    if (v < values[lo]) lo = i
  })
  return {
    high: { value: values[hi], day: days[hi] },
    low: { value: values[lo], day: days[lo] },
    average: values.reduce((s, v) => s + v, 0) / values.length,
    change: values.at(-1) - values[0],
  }
}

// The time ranges to offer: those our payments reach back to, plus All.
export const RANGES = [
  { id: '1M', months: 1, words: 'the past month' },
  { id: '3M', months: 3, words: 'the past 3 months' },
  { id: '6M', months: 6, words: 'the past 6 months' },
  { id: '1Y', months: 12, words: 'the past year' },
  { id: '2Y', months: 24, words: 'the past 2 years' },
]
export function rangeStart(asOf, months) {
  const d = asDate(asOf)
  d.setUTCMonth(d.getUTCMonth() - months)
  return d.toISOString().slice(0, 10)
}
export const rangesFor = (firstDay, asOf) => [
  ...RANGES.filter((r) => rangeStart(asOf, r.months) > firstDay),
  { id: 'All', months: null, words: 'since your first payment here' },
]
