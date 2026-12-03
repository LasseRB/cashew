// "Latest movements": what happened from a given day on, for the front page.
// Pure: no Vue and no browser APIs, so it runs in the tests.
import { summarise } from './finance.js'

const asDate = (iso) => new Date(`${iso}T12:00:00Z`)
export const isoDay = (date) => date.toISOString().slice(0, 10)
// The day `days` days before `iso` ("2026-11-30", 7 -> "2026-11-23").
export function daysBefore(iso, days) {
  const d = asDate(iso)
  d.setUTCDate(d.getUTCDate() - days)
  return isoDay(d)
}

// Moves between your own accounts on one day, gathered per account they left:
// "You moved 5.500 kr out of Everyday: 2.000 kr to Savings, 3.500 kr to Shared home".
// With all accounts shown, each move is counted once (from the side it left). With one
// account shown, money moved in to it is its own line.
function transferLines(list, account) {
  const out = list.filter((t) => t.amount < 0)
  // A move in with no matching move out (the bank only gave one side) still shows.
  const lonelyIn = list.filter(
    (t) => t.amount > 0 && !out.some((u) => u.account === t.transferTo && u.transferTo === t.account && u.amount === -t.amount),
  )
  const lines = []
  const byAccount = (items, side) => {
    const map = new Map()
    for (const t of items) {
      const key = side === 'out' ? t.account : t.transferTo
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(t)
    }
    for (const [key, items] of map) {
      lines.push({
        kind: 'moved',
        side,
        account: key, // the account the money left (side 'out') or came from (side 'in')
        amount: items.reduce((s, t) => s + Math.abs(t.amount), 0),
        parts: items.map((t) => ({ id: t.id, other: side === 'out' ? t.transferTo : t.account, amount: Math.abs(t.amount) })),
      })
    }
  }
  if (account === 'all') {
    byAccount(out, 'out')
    byAccount(lonelyIn, 'in')
  } else {
    byAccount(out, 'out')
    byAccount(list.filter((t) => t.amount > 0), 'in')
  }
  return lines
}

// Everything booked from `since` (a day, included) on, for one account or 'all'.
// Returns the totals and the days, newest first. Each day lists money in first, then
// money out (biggest first), then moves between your own accounts.
export function latestMovements(transactions, { since, account = 'all' }) {
  const list = transactions.filter((t) => t.date >= since && (account === 'all' || t.account === account))
  const dates = [...new Set(list.map((t) => t.date))].sort().reverse()
  const days = dates.map((date) => {
    const today = list.filter((t) => t.date === date)
    const real = today.filter((t) => !t.transferTo)
    const payments = [
      ...real.filter((t) => t.amount > 0).sort((a, b) => b.amount - a.amount),
      ...real.filter((t) => t.amount <= 0).sort((a, b) => a.amount - b.amount),
    ].map((t) => ({ kind: 'payment', payment: t }))
    const s = summarise(today)
    return {
      date,
      moneyIn: s.moneyIn,
      moneyOut: s.moneyOut,
      items: [...payments, ...transferLines(today.filter((t) => t.transferTo), account)],
    }
  })
  const totals = summarise(list)
  // The moves as the lines show them: each once (with one account: what left and came in).
  const moved = days.flatMap((d) => d.items).filter((i) => i.kind === 'moved')
  return {
    since,
    count: list.length,
    moneyIn: totals.moneyIn,
    moneyOut: totals.moneyOut,
    moved: moved.reduce((s, line) => s + line.amount, 0),
    days,
  }
}

// When your visits were, kept as { previous, latest } (ISO times). A visit more than an
// hour after the latest one is a new visit, so a reload doesn't reset "since last time".
export function nextVisits(saved, now, gapMs = 60 * 60 * 1000) {
  const latest = saved?.latest
  if (latest && now - new Date(latest) < gapMs) return { previous: saved.previous ?? null, latest: now.toISOString() }
  return { previous: latest ?? null, latest: now.toISOString() }
}
