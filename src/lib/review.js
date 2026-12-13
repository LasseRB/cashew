// The month review (MonthStory.vue) and savings goals (SavingsGoal.vue): plain
// calculations on the same numbers as the rest of the app.
import { addMonth, categoryTotals, counted, monthOf, monthsBetween, select, selectRange, summarise, UNSORTED, upToDay } from './finance.js'

// Payments under this many kroner count as small in the review
export const SMALL = 100

const monthBefore = (month) => {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

// A finished month, or several (from to month), for one account ('all' for every account
// together): how it went, where the money went, and how it compares with the same number of
// months just before (when the payments reach back that far). soFar: the day reached when
// the last month is still going; the months before then count only up to that day in their
// last month, so a part of a month is never compared with a whole one.
// sortedByYou: ids of payments you gave a category yourself (the rest came with one).
export function monthReview(transactions, { month, from = month, account = 'all', categories = [], soFar = null, sortedByYou = new Set() }) {
  const list = counted(selectRange(transactions, from, month, account))
  const summary = summarise(list)
  const outRows = categoryTotals(list, categories, 'out')
  // "Needs sorting" is not a category: it is left out of the top ones and counted on its own
  const spending = outRows.filter((r) => r.value > 0 && r.name !== UNSORTED).sort((a, b) => b.value - a.value)
  const unsortedOut = outRows.find((r) => r.name === UNSORTED)?.value ?? 0
  const payments = list.filter((t) => !t.transferTo)
  const sorted = payments.filter((t) => t.category !== UNSORTED).length
  // Your own sorting: how many, and the category you put most of them in
  const mine = payments.filter((t) => sortedByYou.has(t.id) && t.category !== UNSORTED)
  const intoCount = new Map()
  for (const t of mine) intoCount.set(t.category, (intoCount.get(t.category) ?? 0) + 1)
  const into = [...intoCount].sort((a, b) => b[1] - a[1])[0]

  // The period before: as many months, ending the month before `from`
  const count = monthsBetween(from, month).length
  const beforeTo = monthBefore(from)
  let beforeFrom = beforeTo
  for (let i = 1; i < count; i++) beforeFrom = monthBefore(beforeFrom)
  const firstData = transactions.reduce((min, t) => (monthOf(t) < min ? monthOf(t) : min), '9999-99')

  let compare = null
  const cut = (t) => !soFar || monthOf(t) !== beforeTo || upToDay([t], soFar).length
  const before = beforeFrom >= firstData ? counted(selectRange(transactions, beforeFrom, beforeTo, account)).filter(cut) : []
  if (before.length) {
    const was = summarise(before)
    const wasByName = new Map(categoryTotals(before, categories, 'out').map((r) => [r.name, r.value]))
    // The category whose spending changed the most, up or down
    const changes = [...new Set([...wasByName.keys(), ...spending.map((r) => r.name)])]
      .filter((name) => name !== UNSORTED)
      .map((name) => ({ name, diff: (spending.find((r) => r.name === name)?.value ?? 0) - (wasByName.get(name) ?? 0) }))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    compare = { from: beforeFrom, month: beforeTo, moneyOut: was.moneyOut, diff: summary.moneyOut - was.moneyOut, biggest: changes[0]?.diff ? changes[0] : null }
  }
  // Habits, from money out (not moves between your own accounts)
  const spent = payments.filter((t) => t.amount < 0)
  const byName = new Map()
  for (const t of spent) {
    const place = byName.get(t.name) ?? { name: t.name, count: 0, value: 0 }
    place.count += 1
    place.value -= t.amount
    byName.set(t.name, place)
  }
  // The place you paid most often (twice or more), the bigger total if tied
  const regular = [...byName.values()].filter((p) => p.count > 1).sort((a, b) => b.count - a.count || b.value - a.value)[0] ?? null
  const biggest = spent.reduce((max, t) => (!max || t.amount < max.amount ? t : max), null)
  // How many payments on each day of the week, Monday first
  const weekdays = [0, 0, 0, 0, 0, 0, 0]
  for (const t of spent) weekdays[(new Date(`${t.date}T12:00:00Z`).getUTCDay() + 6) % 7] += 1
  const busiest = spent.length ? weekdays.indexOf(Math.max(...weekdays)) : null
  // Small payments, under SMALL kr each
  const small = spent.filter((t) => -t.amount < SMALL)

  return {
    from,
    month,
    months: count,
    soFar,
    summary,
    mood: summary.change >= 0 ? 'calm' : 'busy',
    unsortedOut,
    top: spending.slice(0, 3).map((r) => ({ ...r, share: summary.moneyOut ? r.value / summary.moneyOut : 0 })),
    payments: payments.length,
    byYou: { count: mine.length, into: into ? { name: into[0], count: into[1] } : null },
    sorted,
    compare,
    regular,
    biggest: biggest ? { name: biggest.name, date: biggest.date, value: -biggest.amount } : null,
    weekdays,
    busiest,
    small: { count: small.length, value: -small.reduce((sum, t) => sum + t.amount, 0), under: SMALL },
  }
}

// How much an account grew on average a month over the last `count` whole months before
// asOf's month (money in, out and moves between your accounts). null with no payments then.
export function savingPace(transactions, account, asOf, count = 3) {
  let month = asOf.slice(0, 7)
  const changes = []
  for (let i = 0; i < count; i++) {
    month = monthBefore(month)
    const list = counted(select(transactions, month, account))
    if (list.length) changes.push(summarise(list).change)
  }
  if (!changes.length) return null
  return { perMonth: changes.reduce((s, c) => s + c, 0) / changes.length, months: changes.length }
}

// Where a goal stands: how far (0–1), what is left, and at the pace above, the month it
// is reached (null when the account has not been growing).
export function goalOutlook({ balance, target, pace, asOf }) {
  const progress = target > 0 ? Math.min(1, Math.max(0, balance / target)) : 0
  const left = Math.max(0, target - balance)
  if (!left) return { progress: 1, left: 0, reached: true, by: null }
  let by = null
  if (pace && pace.perMonth > 0) {
    const months = Math.ceil(left / pace.perMonth)
    if (months <= 600) {
      by = asOf.slice(0, 7)
      for (let i = 0; i < months; i++) by = addMonth(by)
    }
  }
  return { progress, left, reached: false, by }
}
