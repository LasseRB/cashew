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

// Payments for one account or 'all': from `since` (a day, included) on, or, with `only`,
// those it says yes to (the ones you haven't seen). Returns the totals and the days,
// newest first. Each day lists money in first, then money out (biggest first), then
// moves between your own accounts.
export function latestMovements(transactions, { since = null, only = null, account = 'all' }) {
  const list = transactions.filter(
    (t) => (only ? only(t) : t.date >= since) && (account === 'all' || t.account === account),
  )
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
    since: since ?? dates.at(-1) ?? null,
    count: list.length,
    moneyIn: totals.moneyIn,
    moneyOut: totals.moneyOut,
    moved: moved.reduce((s, line) => s + line.amount, 0),
    days,
  }
}

// A payment by what it is, not by the bank's id: banks give some payments (often pending
// ones) a new id each time we fetch, and change the date when they book them. Two payments
// with the same key are told apart by counting (see newSince).
export const paymentKey = (t) => `${t.account}|${Math.round(t.amount * 100)}|${String(t.name ?? '').trim().toLowerCase()}`

const countKeys = (keys) => {
  const counts = new Map()
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1)
  return counts
}
// Both lists together, each key as many times as the list that has it most.
function mergeKeys(a, b) {
  const counts = countKeys(a)
  for (const [k, n] of countKeys(b)) counts.set(k, Math.max(n, counts.get(k) ?? 0))
  return [...counts].flatMap(([k, n]) => Array(n).fill(k))
}

// Your visits, kept as { v: 2, previous, started, seen, before }:
//   previous, started when your last visit and this one began (ISO times)
//   seen              the payments shown to you so far, this visit included (paymentKey,
//                     once per payment, so two coffees at the same price count twice)
//   before            the same, as it was at the end of your last visit: what isn't in it
//                     is new since then (null: not known yet, see newSince)
// `payments` are the ones up to today: payments dated later haven't happened yet.
// Opening the app again within an hour of when this visit began is the same visit, so a
// reload or fetching again keeps "new since last time" as it was (and adds what came in
// to `seen`). The hour counts from the start, so using the app often still makes new visits.
// Older versions kept the bank's ids instead (no `v`); those can't be compared, so they
// start over, keeping only when you were here.
export function nextVisits(saved, now, payments = [], gapMs = 60 * 60 * 1000) {
  const keys = payments.map(paymentKey)
  const started = saved?.started ?? saved?.latest ?? null // `latest`: kept by older versions
  const current = saved?.v === 2
  const seen = current && Array.isArray(saved.seen) ? saved.seen : null
  if (started && now - new Date(started) < gapMs) {
    return {
      v: 2,
      previous: saved.previous ?? null,
      started,
      seen: mergeKeys(seen ?? [], keys),
      before: current && Array.isArray(saved.before) ? saved.before : null,
    }
  }
  return { v: 2, previous: started, started: now.toISOString(), seen: keys, before: seen }
}

// Which payments are new since your last visit, as a test for one payment (null on your
// first visit, when there is nothing to compare with). With what you had seen: for each
// kind of payment, the oldest ones are the ones you saw and any more are new. Without it
// (a visit saved by an older version): payments dated after your last visit's day, as a
// payment can't be "earlier today" without a time. Never payments dated after `today`.
export function newSince(visits, transactions, visitDay, today) {
  const past = transactions.filter((t) => t.date <= today)
  if (visits?.before) {
    const left = countKeys(visits.before)
    const isNew = new Set()
    const byAge = [...past].sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)))
    for (const t of byAge) {
      const k = paymentKey(t)
      const n = left.get(k) ?? 0
      if (n > 0) left.set(k, n - 1)
      else isNew.add(t.id)
    }
    return (t) => isNew.has(t.id)
  }
  if (visitDay) return (t) => t.date > visitDay && t.date <= today
  return null
}

// Latest keeps two lists of marks, each mark { id, key, date } for one payment:
//   kept  payments that needed a category when they were new, kept on Latest until you sort
//         them or mark them as seen (only with "Keep payments that need sorting" on)
//   seen  payments you marked as seen this visit: they leave "Since last login"
// A mark finds its payment by id. If the bank gave it a new id (it does for some pending
// payments), by what it is (paymentKey) on or after the day it was marked.
export const markFor = (t) => ({ id: t.id, key: paymentKey(t), date: t.date })

// Each mark with the payment it points to (null when it is gone), in the marks' order.
export function resolveMarks(marks, transactions) {
  const byId = new Map(transactions.map((t) => [t.id, t]))
  const taken = new Set(marks.filter((m) => byId.has(m.id)).map((m) => m.id))
  return marks.map((mark) => {
    if (byId.has(mark.id)) return { mark, payment: byId.get(mark.id) }
    const payment = transactions
      .filter((t) => !taken.has(t.id) && paymentKey(t) === mark.key && t.date >= mark.date)
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
    if (payment) taken.add(payment.id)
    return { mark, payment }
  })
}
// The ids of the payments the marks point to.
export const matchMarks = (marks, transactions) =>
  new Set(resolveMarks(marks, transactions).filter((r) => r.payment).map((r) => r.payment.id))
// The marks less the one pointing to payment `id`.
export const withoutMark = (marks, transactions, id) =>
  resolveMarks(marks, transactions).filter((r) => r.payment?.id !== id).map((r) => r.mark)

// At login: what Latest keeps for review. `saved` is { visit, kept, seen } as last stored;
// `isNew` tests which payments are new this visit (or null); `unsorted` tests whether one
// still needs a category. Returns what to store now and the ids kept from earlier visits.
// Kept payments that are sorted (or gone) drop off; with keep off, the list empties.
// Seen marks last one visit (`visit` is when it began): after it, those payments aren't
// new any more anyway.
export function reviewAtLogin(saved, { visit, transactions, isNew, unsorted, keep }) {
  const sameVisit = saved?.visit === visit
  const seen = sameVisit && Array.isArray(saved.seen) ? saved.seen : []
  const keptBefore = keep && Array.isArray(saved?.kept) ? saved.kept : []
  const keptIds = matchMarks(keptBefore, transactions)
  const seenIds = matchMarks(seen, transactions)
  const kept = transactions.filter(
    (t) => unsorted(t) && !seenIds.has(t.id) && (keptIds.has(t.id) || (keep && isNew?.(t))),
  )
  return {
    stored: { visit, kept: kept.map(markFor), seen },
    keptIds: new Set(kept.filter((t) => keptIds.has(t.id)).map((t) => t.id)),
  }
}
