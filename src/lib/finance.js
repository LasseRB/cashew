// Pure money logic: no Vue and no browser APIs, so it can be tested with plain Node.
export const UNSORTED = 'Needs sorting'
export const TRANSFERS = 'Between your accounts'
// One list for money in and money out, so both sides of a payment can share a category.
export const DEFAULT_CATEGORIES = [
  'Home', 'Groceries', 'Eating out', 'Transport', 'Subscriptions', 'Shopping', 'Fun', 'Health', 'Other',
  'Salary', 'Refunds', 'Other income',
]

// Which kind of payment each starting category is offered for: 'out', 'in' or 'both'.
// You can change this per category (right-click it in the sidebar).
const STARTS_IN = ['Salary', 'Refunds', 'Other income']
export const defaultShowFor = (name) => (STARTS_IN.includes(name) ? 'in' : DEFAULT_CATEGORIES.includes(name) ? 'out' : 'both')
export const showsFor = (setting, dir) => !setting || setting === 'both' || setting === dir

export const monthOf = (t) => t.date.slice(0, 7)
export const direction = (t) => (t.amount < 0 ? 'out' : 'in')
export const kind = (t) => (t.transferTo ? 'transfer' : direction(t))
export const total = (list) => list.reduce((sum, t) => sum + t.amount, 0)
// Planned: dated after today. The bank lists payments it will send later (fixed transfers,
// Betalingsservice); they haven't happened, so totals leave them out until their day.
export const isPlanned = (t, today) => t.date > today
export const counted = (list) => list.filter((t) => !t.planned)

export const select = (transactions, month, account) =>
  transactions.filter((t) => monthOf(t) === month && (account === 'all' || t.account === account))
// Payments from the months `from` to `to` (both included).
export const selectRange = (transactions, from, to, account) =>
  transactions.filter((t) => monthOf(t) >= from && monthOf(t) <= to && (account === 'all' || t.account === account))

const daysIn = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()

// How far the data reaches into `month`: the day of asOf while the month is still
// going, or null when the month is complete (or in the past).
export function daysSoFar(month, asOf) {
  if (asOf.slice(0, 7) !== month) return null
  const day = +asOf.slice(8, 10)
  return day >= daysIn(month) ? null : day
}
// Payments from the first `day` days of their month, for a fair comparison.
// Shorter months are counted in full (day 31 covers all of November).
export const upToDay = (list, day) => list.filter((t) => +t.date.slice(8, 10) <= day)
export const lastDay = (month, day) => Math.min(day, daysIn(month))

export function summarise(list) {
  const real = list.filter((t) => !t.transferTo)
  const moneyIn = total(real.filter((t) => t.amount > 0))
  const moneyOut = -total(real.filter((t) => t.amount < 0))
  const moved = total(list.filter((t) => t.transferTo))
  return { moneyIn, moneyOut, moved, inMinusOut: moneyIn - moneyOut, change: moneyIn - moneyOut + moved }
}

export function categoryTotals(list, categories, dir) {
  const pool = list.filter((t) => !t.transferTo && direction(t) === dir)
  return [...categories, UNSORTED]
    .map((name) => ({ name, value: Math.abs(total(pool.filter((t) => t.category === name))) }))
    .filter((row) => row.name !== UNSORTED || row.value > 0)
}

// Which payments change when one is categorised: same name and direction,
// and either unsorted or still in the same old category.
export function matching(transactions, target) {
  return transactions.filter(
    (t) =>
      !t.transferTo &&
      t.name === target.name &&
      direction(t) === direction(target) &&
      (t.id === target.id || t.category === UNSORTED || t.category === target.category),
  )
}

const SORTERS = {
  new: (a, b) => b.date.localeCompare(a.date),
  old: (a, b) => a.date.localeCompare(b.date),
  big: (a, b) => Math.abs(b.amount) - Math.abs(a.amount),
  small: (a, b) => Math.abs(a.amount) - Math.abs(b.amount),
}
export const sortPayments = (list, order) => [...list].sort(SORTERS[order])

export function addMonth(month) {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
const previousMonths = (asOf, count) => {
  let [y, m] = asOf.slice(0, 7).split('-').map(Number)
  const months = []
  for (let i = 0; i < count; i++) {
    months.unshift(`${y}-${String(m).padStart(2, '0')}`)
    if (--m === 0) { m = 12; y-- }
  }
  return months
}
const keyOf = (t) => `${t.account}|${t.name}|${direction(t)}`

// A cautious estimate. A payment is "expected" only if it happened exactly once in
// each of the last three months, within 3 days, with amounts within 20%.
// It assumes asOf is the last day of a month or close to it.
export function estimateRecurring(transactions, asOf) {
  const months = previousMonths(asOf, 3)
  const groups = new Map()
  for (const t of transactions) {
    if (t.date > asOf || !months.includes(monthOf(t))) continue
    if (!groups.has(keyOf(t))) groups.set(keyOf(t), [])
    groups.get(keyOf(t)).push(t)
  }
  const result = []
  for (const group of groups.values()) {
    if (group.length !== 3 || new Set(group.map(monthOf)).size !== 3) continue
    const days = group.map((t) => Number(t.date.slice(8)))
    const sizes = group.map((t) => Math.abs(t.amount))
    if (Math.max(...days) - Math.min(...days) > 3) continue
    if (Math.max(...sizes) > Math.min(...sizes) * 1.2) continue
    const latest = sortPayments(group, 'new')[0]
    const day = Math.min(Number(latest.date.slice(8)), 28)
    result.push({
      date: `${addMonth(asOf.slice(0, 7))}-${String(day).padStart(2, '0')}`,
      account: latest.account,
      name: latest.name,
      amount: latest.amount,
      transferTo: latest.transferTo,
    })
  }
  return result
}

// Scheduled items from the bank win over our estimate for the same payment and month.
export function upcoming({ transactions, scheduled, asOf }, account, days = 31) {
  const end = new Date(`${asOf}T12:00:00Z`)
  end.setUTCDate(end.getUTCDate() + days)
  const last = end.toISOString().slice(0, 10)
  const known = new Set(scheduled.map((s) => `${keyOf(s)}|${monthOf(s)}`))
  return [
    ...scheduled.map((s) => ({ ...s, source: 'scheduled' })),
    ...estimateRecurring(transactions, asOf)
      .filter((e) => !known.has(`${keyOf(e)}|${monthOf(e)}`))
      .map((e) => ({ ...e, source: 'expected' })),
  ]
    .filter((p) => p.date > asOf && p.date <= last)
    .filter((p) => (account === 'all' ? !p.transferTo : p.account === account))
    .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount)
}

export function forecast(balance, items) {
  const goingOut = -total(items.filter((p) => p.amount < 0))
  const comingIn = total(items.filter((p) => p.amount > 0))
  return { goingOut, comingIn, afterOut: balance - goingOut, afterBoth: balance - goingOut + comingIn }
}

// Every month from `from` to `to`, both included ("2026-11", "2026-12", ...).
export function monthsBetween(from, to) {
  const list = []
  for (let m = from; m <= to; m = addMonth(m)) list.push(m)
  return list
}

// Everything the statistics view shows, for the months `from` to `to` (one or many)
// and an account (or 'all'):
// - totals, categories and places add up the whole range;
// - changes compare it with the same number of months just before (when all of them
//   have payments fetched);
// - the month-by-month charts show the range, or at least 3 months for context.
// While the last month is still going (soFar is its day), the months it is compared
// with count only the same days of their last month, so it stays fair.
// Moves between your own accounts are left out throughout.
export function statistics(transactions, { months, from, to, account, categories, soFar = null, top = 5 }) {
  const end = months.indexOf(to)
  const start = Math.min(end, Math.max(0, months.indexOf(from ?? to)))
  const period = months.slice(start, end + 1)
  // Compared only when every one of those months is after the first payment fetched.
  const firstData = transactions.reduce((min, t) => (monthOf(t) < min ? monthOf(t) : min), '9999-99')
  const before = start - period.length >= 0 && months[start - period.length] >= firstData ? months.slice(start - period.length, start) : null
  const chartMonths = months.slice(Math.max(0, Math.min(start, end - 2)), end + 1)

  const monthList = (m) => select(transactions, m, account)
  // Earlier months cut to the same days while the last month is still going.
  const cut = (m) => (soFar && m !== to ? upToDay(monthList(m), soFar) : monthList(m))
  const now = period.flatMap(monthList)
  const previous = before ? [...before.slice(0, -1).flatMap(monthList), ...cut(before.at(-1))] : null
  const perMonth = chartMonths.map(cut)

  const spending = (list) => list.filter((t) => !t.transferTo && t.amount < 0)
  const spentOn = (list, name) => -total(spending(list).filter((t) => t.category === name))

  const rows = [...categories, UNSORTED]
    .map((name) => {
      const value = spentOn(now, name)
      const was = previous ? spentOn(previous, name) : null
      const values = perMonth.map((list) => spentOn(list, name))
      const latest = values.at(-1)
      const average = values.reduce((a, b) => a + b, 0) / values.length
      const biggest = spending(now).filter((t) => t.category === name).sort((a, b) => a.amount - b.amount)[0]
      return {
        name, value, previous: was, values, latest, average,
        change: was === null ? null : value - was,
        vsAverage: values.length > 1 && average ? latest / average - 1 : null,
        biggest: biggest ? { name: biggest.name, value: -biggest.amount } : null,
      }
    })
    .filter((row) => row.value > 0 || row.previous > 0 || row.values.some((v) => v > 0))

  const places = new Map()
  for (const t of spending(now)) {
    const place = places.get(t.name) ?? { name: t.name, value: 0, count: 0, category: t.category }
    place.value -= t.amount
    place.count += 1
    places.set(t.name, place)
  }

  const summary = summarise(now)
  return {
    period, // the months added up
    before, // the same number of months just before, or null
    months: chartMonths, // the months in the month-by-month charts
    summary,
    previousOut: previous ? summarise(previous).moneyOut : null,
    kept: summary.moneyIn > 0 ? summary.inMinusOut / summary.moneyIn : null,
    perMonth: chartMonths.map((m, k) => {
      const { moneyIn, moneyOut } = summarise(perMonth[k])
      return { month: m, moneyIn, moneyOut }
    }),
    categories: rows.filter((r) => r.value > 0 || r.previous > 0).sort((a, b) => b.value - a.value),
    trends: rows.filter((r) => r.values.some((v) => v > 0)),
    changes: rows.filter((r) => r.change > 0 && r.name !== UNSORTED).sort((a, b) => b.change - a.change).slice(0, 3),
    places: [...places.values()].sort((a, b) => b.value - a.value).slice(0, top),
  }
}

// A round step for chart gridlines: about `lines` lines up to `max`.
export function niceStep(max, lines = 3) {
  if (max <= 0) return 1
  const raw = max / lines
  const power = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)
}
