// The Budget tab's year table (BudgetView.vue): plain sums, no Vue and no browser APIs,
// so it can be tested with plain Node.
//
// One budget for all accounts. A row's months are real payments up to today and the plan
// after that. On one account, the plan is your plan times that account's share of the
// category over your usual year, and rows with nothing on that account are left out.
//
// Your budget choices (`choices.budget`, synced one entry per key, see choiceEntries.js):
//   groups          [{ id, title, cats }]: the headlines, in order, and their categories
//   plan:YYYY       { category: kr a month } (all accounts). Missing: no budget that year yet
//   start:YYYY      how that year's budget started: 'history' or 'empty' (you can switch)
//   months:YYYY     { category: { month: kr } }: a month you typed over the plan
//   own:YYYY        { headline id: { plan, months } }: headlines you type into yourself
//   repeats         { "account|name": { state: 'yes' | 'no', every, amount } }
//   items           { id: { name, category, amount, year, month, account } }: payments you
//                   expect (amount below 0 goes out, above 0 comes in)
//   calc            the two sums at the end of each row, e.g. ['usual', 'year']
// Payments you left out (the payment menu) are in `choices.budgetSkip`.
import { UNSORTED, monthOf } from './finance.js'
import { addMonths, regularBills } from './bills.js'

// Moves to your savings accounts, as one row.
export const SAVING = '__saving'
export const SAVING_NAME = 'Saving'

export const DEFAULT_HEADLINES = [
  { id: 'fixed', title: 'Fixed costs', cats: ['Home', 'Subscriptions', 'Other'] },
  { id: 'daily', title: 'Daily life', cats: ['Groceries', 'Eating out', 'Transport', 'Health'] },
  { id: 'fun', title: 'Fun and extras', cats: ['Shopping', 'Fun'] },
  { id: 'saving', title: 'Saving', cats: [SAVING] },
]
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const EVERY = { 1: 'every month', 3: 'every quarter', 6: 'twice a year', 12: 'once a year' }

export const isSavings = (a) => /saving|opsparing/i.test(`${a?.info?.type ?? ''} ${a?.info?.product ?? ''} ${a?.name ?? ''}`)

const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`
const monthIndex = (key) => +key.slice(0, 4) * 12 + +key.slice(5, 7) - 1
const keyOf = (i) => ym(Math.floor(i / 12), (i % 12) + 1)
const sum = (list) => list.reduce((s, v) => s + v, 0)
export const roundTo = (v, step = 50) => Math.round(v / step) * step

// Money in: categories offered only for money in, and unsorted money that came in.
export const isIncome = (category, showFor, amount = 0) =>
  category === UNSORTED ? amount > 0 : showFor?.[category] === 'in'

// The two sums at the end of each row.
export const CALCS = {
  usual: { label: 'Usual month', help: 'The average month over your last 12 whole months' },
  year: { label: 'Year so far', help: 'Everything this year up to today' },
  avg: { label: 'Average this year', help: 'The whole months of this year' },
  max: { label: 'Biggest month', help: 'Up to today' },
  min: { label: 'Smallest month', help: 'The whole months of this year' },
  total: { label: 'Whole year', help: 'Real months plus the plan for the rest' },
}
export function calcValue(kind, row, states) {
  const vals = row.values
  const whole = vals.filter((_, i) => states[i] === 'past')
  const upToNow = vals.filter((_, i) => states[i] !== 'future')
  const avg = (list) => (list.length ? sum(list) / list.length : null)
  if (kind === 'usual') return row.usual ?? null
  if (kind === 'year') return sum(upToNow)
  if (kind === 'avg') return avg(whole)
  if (kind === 'max') return upToNow.length ? Math.max(...upToNow) : null
  if (kind === 'min') return whole.length ? Math.min(...whole) : null
  if (kind === 'total') return sum(vals)
  return null
}

// The headlines to show: yours, or the starting ones for the categories you have.
export function headlinesFor(saved, { categories, showFor, hasSaving }) {
  if (Array.isArray(saved) && saved.length) return saved
  return DEFAULT_HEADLINES.map((g) => ({
    ...g,
    cats: g.cats.filter((c) => (c === SAVING ? hasSaving : categories.includes(c) && showFor?.[c] !== 'in')),
  })).filter((g) => g.cats.length || g.id !== 'saving')
}

// The whole table for one year and one account ('all' for every account).
export function budgetTable({ payments, accounts, categories, showFor = {}, account = 'all', year, asOf, budget = {}, skip = [] }) {
  const today = monthIndex(asOf.slice(0, 7))
  const yearStart = year * 12
  const states = MONTH_NAMES.map((_, i) => (yearStart + i < today ? 'past' : yearStart + i === today ? 'now' : 'future'))
  const all = account === 'all'
  const left = new Set(skip)
  const pool = payments.filter((t) => !t.planned && t.date <= asOf && !left.has(t.id))
  const savers = new Set(accounts.filter(isSavings).map((a) => a.id))
  const hasSaving = savers.size > 0 && (all || !savers.has(account))
  const inAccount = (t) => all || t.account === account

  // Which row a payment counts in: a category, Money in ('in'), Saving, a move between
  // this account and another ('moved'), or nothing (moves that cancel out).
  function rowOf(t, acct = account) {
    if (t.transferTo) {
      // Saving: moves between a savings account and another one, counted on the other
      // account's side (both sides of a move are listed, so each is counted once).
      const saving = savers.has(t.transferTo) && !savers.has(t.account)
      if (acct === 'all') return saving ? SAVING : null
      if (t.account !== acct) return null
      if (saving) return SAVING
      return 'moved'
    }
    const category = t.category ?? UNSORTED
    return isIncome(category, showFor, t.amount) ? 'in' : category
  }
  // Real amounts per row and month: { row: Map(month key → kr) }, spending as a plus.
  const real = new Map()
  const realAll = new Map() // every account, for each account's share
  const movedIn = new Map()
  const movedOut = new Map()
  // Regular payments that come every 3, 6 or 12 months: guessed from all accounts.
  const regular = regularBills(pool, { asOf }).filter((r) => r.every > 1)
  const repeatChoice = (key) => budget.repeats?.[key] ?? {}
  const inPlan = new Set(regular.filter((r) => repeatChoice(r.id).state === 'yes').flatMap((r) => r.payments))
  const base = new Map() // without the repeats you put in the plan
  const add = (map, row, key, v) => {
    if (!map.has(row)) map.set(row, new Map())
    const m = map.get(row)
    m.set(key, (m.get(key) ?? 0) + v)
  }
  for (const t of pool) {
    const everyRow = all ? null : rowOf(t, 'all')
    if (everyRow && everyRow !== 'in') add(realAll, everyRow, monthOf(t), -t.amount)
    if (!inAccount(t)) continue
    const row = rowOf(t)
    if (!row) continue
    const key = monthOf(t)
    if (row === 'moved') {
      add(t.amount > 0 ? movedIn : movedOut, 'moved', key, Math.abs(t.amount))
      continue
    }
    const v = row === 'in' ? t.amount : -t.amount
    add(real, row, key, v)
    if (!inPlan.has(t.id)) add(base, row, key, v)
  }
  const realIn = (map, row, i) => map.get(row)?.get(keyOf(i)) ?? 0

  // Your usual year: the last 12 whole months, from the first month with payments.
  const first = pool.length ? Math.min(...pool.map((t) => monthIndex(monthOf(t)))) : today
  const window = []
  for (let i = Math.max(first, today - 12); i < today; i++) window.push(i)
  const usualOf = (map, row) => (window.length ? sum(window.map((i) => realIn(map, row, i))) / window.length : null)

  // On one account: its share of each category over your usual year.
  const share = (row) => {
    if (all) return 1
    const mine = sum(window.map((i) => realIn(real, row, i)))
    const every = sum(window.map((i) => realIn(realAll, row, i)))
    return every > 0 ? Math.max(0, Math.min(1, mine / every)) : 0
  }

  const plan = budget[`plan:${year}`] ?? null
  const typed = budget[`months:${year}`] ?? {}
  const items = Object.entries(budget.items ?? {}).map(([id, it]) => ({ id, ...it }))
    .filter((it) => it.year === year && (all || it.account === account))

  // A repeat's months in this year: its next due date, then every `every` months.
  const repeats = regular.map((r) => {
    const c = repeatChoice(r.id)
    const every = [1, 3, 6, 12].includes(c.every) ? c.every : r.every
    const amount = Number.isFinite(c.amount) ? c.amount : Math.round(r.amount)
    const months = new Set()
    for (let d = r.due; +d.slice(0, 4) <= year; d = addMonths(d, every)) if (+d.slice(0, 4) === year) months.add(+d.slice(5, 7))
    const paid = new Set(r.payments)
    const values = MONTH_NAMES.map((_, i) => states[i] === 'future'
      ? (months.has(i + 1) ? amount : 0)
      : -sum(pool.filter((t) => paid.has(t.id) && monthIndex(monthOf(t)) === yearStart + i).map((t) => t.amount)))
    return { key: r.id, name: r.name, account: r.account, category: r.category, every, amount, state: c.state ?? 'suggested', months: [...months].sort((a, b) => a - b), values }
  }).filter((r) => r.state !== 'no' && (all || r.account === account))

  // Spending rows: every category but money-in ones, plus Saving.
  function categoryRow(cat) {
    const s = share(cat)
    const mine = typed[cat] ?? {}
    const reps = repeats.filter((r) => r.category === cat)
    const its = items.filter((it) => it.category === cat)
    const planned = plan ? (plan[cat] ?? 0) * s : null
    const values = states.map((st, i) => {
      if (st !== 'future') return realIn(real, cat, yearStart + i)
      if (mine[i + 1] != null) return mine[i + 1] * s
      return (planned ?? 0) + sum(reps.filter((r) => r.state === 'yes' && r.months.includes(i + 1)).map((r) => r.amount)) +
        sum(its.filter((it) => it.month === i + 1).map((it) => -it.amount))
    })
    const typedMonths = Object.fromEntries(Object.keys(mine).map((m) => [m, true]))
    const usual = usualOf(real, cat)
    const usualBase = usualOf(base, cat)
    const hasData = window.some((i) => realIn(real, cat, i)) || states.some((st, i) => st !== 'future' && realIn(real, cat, yearStart + i)) || reps.length > 0 || its.length > 0
    return { key: cat, name: cat === SAVING ? SAVING_NAME : cat, values, plan: planned, share: s, typed: typedMonths, usual, usualBase, repeats: reps, items: its, hasData }
  }

  const spendCats = [...categories.filter((c) => showFor[c] !== 'in'), UNSORTED]
  const groups = headlinesFor(budget.groups, { categories, showFor, hasSaving })
  const known = new Set([...categories, UNSORTED, SAVING])
  const grouped = new Set(groups.flatMap((g) => g.cats))
  const rest = spendCats.filter((c) => !grouped.has(c))
  if (hasSaving && !grouped.has(SAVING)) rest.push(SAVING)
  const own = budget[`own:${year}`] ?? {}
  const headlines = [...groups, ...(rest.length ? [{ id: 'none', title: 'Not grouped', cats: rest, fixed: true }] : [])]
    .map((g) => {
      const cats = g.cats.filter((c) => known.has(c) && (c !== SAVING || hasSaving))
      let rows = cats.map(categoryRow)
      // On one account, and for "Not grouped" and unsorted payments, only rows with something in them.
      rows = rows.filter((r) => (all && g.id !== 'none' && r.key !== UNSORTED) || r.hasData || (all && r.plan))
      if (!cats.length && all && !g.fixed) {
        // A headline with no categories: typed in like a spreadsheet.
        const o = own[g.id] ?? {}
        const values = MONTH_NAMES.map((_, i) => o.months?.[i + 1] ?? o.plan ?? 0)
        return { id: g.id, title: g.title, typed: true, rows: [], values, plan: o.plan ?? null, typedMonths: o.months ?? {}, usual: null }
      }
      if (!rows.length) return null
      return {
        id: g.id, title: g.title, fixed: Boolean(g.fixed), typed: false, rows,
        values: MONTH_NAMES.map((_, i) => sum(rows.map((r) => r.values[i]))),
        plan: plan ? sum(rows.map((r) => r.plan ?? 0)) : null,
        usual: rows.every((r) => r.usual == null) ? null : sum(rows.map((r) => r.usual ?? 0)),
      }
    })
    .filter(Boolean)

  // Money in: your real income; for months to come (and this month, until it comes) your usual.
  const usualIn = usualOf(real, 'in') ?? 0
  const incomeItems = items.filter((it) => it.amount > 0 && isIncome(it.category, showFor, it.amount))
  const movesIn = usualOf(movedIn, 'moved') ?? 0
  const movesOut = usualOf(movedOut, 'moved') ?? 0
  const expected = states.map((st, i) => st === 'future' || (st === 'now' && !realIn(real, 'in', yearStart + i)))
  const inValues = states.map((st, i) => {
    const extra = sum(incomeItems.filter((it) => it.month === i + 1).map((it) => it.amount))
    const moved = st === 'future' ? movesIn : realIn(movedIn, 'moved', yearStart + i)
    return (expected[i] ? usualIn + (st === 'future' ? extra : 0) : realIn(real, 'in', yearStart + i)) + moved
  })
  const outValues = states.map((st, i) =>
    sum(headlines.map((h) => h.values[i])) + (st === 'future' ? movesOut : realIn(movedOut, 'moved', yearStart + i)))
  return {
    year, states, all, hasPlan: Boolean(plan), headlines, hasSaving,
    groups: groups.map((g) => ({ id: g.id, title: g.title, cats: [...g.cats] })), incomeItems, hasHistory: window.length > 0,
    moneyIn: { values: inValues, expected, usual: window.length ? usualIn + movesIn : null },
    goingOut: { values: outValues, usual: window.length ? sum(headlines.map((h) => h.usual ?? 0)) + movesOut : null },
    leftOver: { values: inValues.map((v, i) => v - outValues[i]), usual: null },
  }
}

// A first plan from your last 12 months: each category's usual month (without the
// payments that come every quarter or year), rounded to 50 kr.
export function planFromHistory(table) {
  const plan = {}
  for (const h of table.headlines) for (const r of h.rows) if (r.usualBase) plan[r.key] = roundTo(r.usualBase)
  return plan
}

// The table as rows of text and numbers, for CSV and Excel downloads.
export function tableRows(table, calcs = ['usual', 'year']) {
  const head = ['', 'Plan a month', ...MONTH_NAMES, ...calcs.map((c) => CALCS[c].label)]
  const line = (name, row, planValue) => [name, planValue ?? '', ...row.values.map((v) => Math.round(v)), ...calcs.map((c) => {
    const v = calcValue(c, row, table.states)
    return v == null ? '' : Math.round(v)
  })]
  const rows = [head]
  for (const h of table.headlines) {
    rows.push(line(h.title, h, h.plan == null ? '' : Math.round(h.plan)))
    for (const r of h.rows) rows.push(line(`  ${r.name}`, r, r.plan == null ? '' : Math.round(r.plan)))
  }
  rows.push(line('Money in', table.moneyIn), line('Going out', table.goingOut), line('Left over', table.leftOver))
  return rows
}

// A category got a new name: the budget follows it.
export function renameInBudget(budget, from, to) {
  if (Array.isArray(budget.groups)) budget.groups = budget.groups.map((g) => ({ ...g, cats: g.cats.map((c) => (c === from ? to : c)) }))
  for (const key of Object.keys(budget)) {
    if (!/^(plan|months):/.test(key) || !(from in budget[key])) continue
    const { [from]: value, ...rest } = budget[key]
    budget[key] = { ...rest, [to]: value }
  }
  if (budget.items) budget.items = Object.fromEntries(Object.entries(budget.items).map(([id, it]) => [id, it.category === from ? { ...it, category: to } : it]))
}
