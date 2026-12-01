import { computed, reactive, ref } from 'vue'
import { isHex } from '../lib/colors.js'
import * as finance from '../lib/finance.js'
import { accountLabels } from '../lib/format.js'
import { useStoredChoices } from './useStoredChoices.js'

const { UNSORTED, TRANSFERS } = finance

// All app state for one set of data (see README for its shape). Call once in
// LedgerApp.vue and pass what each component needs.
export function useLedger(data, storageKey) {
  const choices = useStoredChoices(storageKey)
  const transactions = ref(
    data.transactions.map((t) => ({ ...t, category: choices.edits[t.id] ?? t.category })),
  )

  const months = [...new Set([...data.transactions.map(finance.monthOf), data.asOf.slice(0, 7)])].sort()
  const view = reactive({
    mode: 'payments', // or 'stats'
    account: 'all',
    month: months.at(-1),
    direction: 'out',
    category: null,
    type: 'all',
    search: '',
    sort: 'new',
    group: 'date',
  })

  // Accounts with your own names where you gave one (bankName keeps the bank's).
  const accounts = computed(() => [
    { id: 'all', name: 'All accounts', balance: data.accounts.reduce((s, a) => s + a.balance, 0) },
    ...data.accounts.map((a) => ({ ...a, name: choices.names[a.id] ?? a.name, bankName: a.name })),
  ])
  const account = computed(() => accounts.value.find((a) => a.id === view.account))
  // Short label for tight places; the full name and number are on the account itself.
  const labels = computed(() => accountLabels(accounts.value))
  const accountName = (id) => labels.value.get(id) ?? id

  // Notes on payments (saved in this browser). An empty note is removed.
  const noteFor = (id) => choices.notes[id] ?? ''
  function setNote(id, text) {
    const clean = String(text ?? '').slice(0, 2000)
    if (clean.trim()) choices.notes[id] = clean
    else delete choices.notes[id]
  }
  const paymentById = (id) => transactions.value.find((t) => t.id === id) ?? null
  // Every payment with the same name and direction, newest first.
  function samePayee(t) {
    const list = transactions.value
      .filter((u) => u.name === t.name && Boolean(u.transferTo) === Boolean(t.transferTo) && (u.amount < 0) === (t.amount < 0))
      .sort((a, b) => b.date.localeCompare(a.date))
    return { count: list.length, total: finance.total(list), others: list.filter((u) => u.id !== t.id).slice(0, 5) }
  }

  // An empty name, or the bank's own, goes back to the bank's name.
  function setAccountName(id, name) {
    const original = data.accounts.find((a) => a.id === id)?.name
    if (original === undefined) return
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!clean || clean === original) delete choices.names[id]
    else choices.names[id] = clean
  }

  const monthList = computed(() => finance.select(transactions.value, view.month, view.account))
  const summary = computed(() => finance.summarise(monthList.value))
  const previousMonth = computed(() => months[months.indexOf(view.month) - 1])
  // While a month is still going, compare it with the same days of the month before.
  const soFar = computed(() => finance.daysSoFar(view.month, data.asOf))
  const previousSummary = computed(() => {
    if (!previousMonth.value) return null
    const list = finance.select(transactions.value, previousMonth.value, view.account)
    return finance.summarise(soFar.value ? finance.upToDay(list, soFar.value) : list)
  })
  const unsorted = computed(() =>
    monthList.value.filter((t) => !t.transferTo && t.category === UNSORTED),
  )
  const categoryRows = computed(() =>
    finance.categoryTotals(monthList.value, choices.categories[view.direction], view.direction),
  )

  const visible = computed(() => {
    const needle = view.search.trim().toLowerCase()
    const list = monthList.value.filter((t) => {
      if (view.type !== 'all' && finance.kind(t) !== view.type) return false
      if (view.category) {
        if (t.transferTo || t.category !== view.category) return false
        // "Needs sorting" covers both directions; other filters follow the sidebar.
        if (view.category !== UNSORTED && finance.direction(t) !== view.direction) return false
      }
      return `${t.name} ${t.category ?? ''} ${choices.notes[t.id] ?? ''}`.toLowerCase().includes(needle)
    })
    return finance.sortPayments(list, view.sort)
  })

  const groups = computed(() => {
    const map = new Map()
    for (const t of visible.value) {
      let key = t.date
      if (view.group === 'cat') key = t.transferTo ? TRANSFERS : t.category
      else if (view.sort === 'big') key = 'Biggest first'
      else if (view.sort === 'small') key = 'Smallest first'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(t)
    }
    const entries = [...map].map(([key, items]) => ({ key, items, sum: finance.total(items) }))
    if (view.group === 'cat') {
      const order = [UNSORTED, ...choices.categories.out, ...choices.categories.in, TRANSFERS]
      entries.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    }
    return entries
  })

  const stats = computed(() =>
    finance.statistics(transactions.value, {
      months, month: view.month, account: view.account, categories: choices.categories.out, soFar: soFar.value,
    }),
  )

  const comingUp = computed(() =>
    finance.upcoming({ ...data, transactions: transactions.value }, view.account),
  )
  const outlook = computed(() => finance.forecast(account.value.balance, comingUp.value))

  const categoriesFor = (dir) => choices.categories[dir]

  const accountColor = (id) => choices.colors.accounts[id] ?? null
  const categoryColor = (name) => choices.colors.categories[name] ?? null
  function setColor(kind, key, color) {
    if (color) choices.colors[kind][key] = color
    else delete choices.colors[kind][key]
  }
  const setAccountColor = (id, color) => setColor('accounts', id, color)
  const setCategoryColor = (name, color) => setColor('categories', name, color)
  const customColors = choices.colors.custom
  function addCustomColor(hex) {
    const value = hex.toLowerCase()
    if (isHex(value) && !customColors.includes(value)) customColors.push(value)
  }
  // Accounts and categories already using it keep their colour.
  function removeCustomColor(hex) {
    const i = customColors.indexOf(hex)
    if (i >= 0) customColors.splice(i, 1)
  }

  const optionsFor = (t) => [UNSORTED, ...categoriesFor(finance.direction(t))]

  function setCategory(t, category) {
    t.category = category
    choices.edits[t.id] = category
  }

  // Returns null if nothing changed, otherwise what happened and how to reverse it.
  function categorise(id, category) {
    const target = transactions.value.find((t) => t.id === id)
    if (!target || target.transferTo || target.category === category) return null
    if (!optionsFor(target).includes(category)) {
      return { error: `"${category}" does not fit this payment's direction.` }
    }
    const hits = finance.matching(transactions.value, target)
    const before = hits.map((t) => [t, t.category])
    hits.forEach((t) => setCategory(t, category))
    return {
      name: target.name,
      count: hits.length,
      undo: () => before.forEach(([t, old]) => setCategory(t, old)),
      onlyThisOne: () => before.forEach(([t, old]) => t.id !== id && setCategory(t, old)),
    }
  }

  function addCategory(name) {
    const clean = name.trim()
    if (!clean) return false
    const taken = [...choices.categories.out, ...choices.categories.in, UNSORTED, TRANSFERS]
    if (taken.some((c) => c.toLowerCase() === clean.toLowerCase())) return false
    choices.categories[view.direction].push(clean)
    return true
  }

  // A new order for the current direction's categories (same names, new order).
  function setCategoryOrder(names) {
    const list = choices.categories[view.direction]
    if (names.length !== list.length || !names.every((n) => list.includes(n))) return
    list.splice(0, list.length, ...names)
  }

  function pickAccount(id) {
    view.account = id
    view.category = null
  }
  function stepMonth(step) {
    const next = months[months.indexOf(view.month) + step]
    if (next) view.month = next
  }
  function toggleDirection() {
    view.direction = view.direction === 'out' ? 'in' : 'out'
    view.category = null
  }
  function filterCategory(name) {
    view.category = view.category === name ? null : name
    view.type = 'all'
  }
  function filterType(type) {
    view.type = type
    view.category = null
  }

  return {
    asOf: data.asOf, view, months, accounts, account, accountName,
    summary, soFar, previousMonth, previousSummary, unsorted, categoryRows, groups, stats,
    comingUp, outlook, categoriesFor, optionsFor, categorise, addCategory, setCategoryOrder,
    pickAccount, stepMonth, toggleDirection, filterCategory, filterType,
    accountColor, categoryColor, setAccountColor, setCategoryColor, setAccountName,
    noteFor, setNote, paymentById, samePayee,
    customColors, addCustomColor, removeCustomColor,
    statsLayout: computed(() => choices.statsLayout),
    setStatsLayout: (layout) => (choices.statsLayout = layout),
  }
}
