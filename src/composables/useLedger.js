import { computed, reactive, ref, shallowRef } from 'vue'
import { isHex } from '../lib/colors.js'
import * as finance from '../lib/finance.js'
import { accountLabels, localToday } from '../lib/format.js'
import { cardsByAccount, withTypedDigits } from '../lib/cards.js'
import { suggestCategories } from '../lib/suggest.js'
import { billsOverview, cleanBill } from '../lib/bills.js'
import { subscriptionsOverview } from '../lib/subscriptions.js'
import { cleanPicture, payeeKey, pictureFor as pictureOf, shopPayees } from '../lib/pictures.js'
import { markFor, resolveMarks, withoutMark } from '../lib/movements.js'
import { useStoredChoices } from './useStoredChoices.js'
import { budgetTable, renameInBudget } from '../lib/budget.js'

const { UNSORTED, TRANSFERS } = finance

// All app state for one set of data (see README for its shape). Call once in
// LedgerApp.vue and pass what each component needs.
export function useLedger(first, storageKey) {
  const choices = useStoredChoices(storageKey)
  // The bank's data. Replaced in place (replaceData) when newer data comes in the
  // background, so what you are looking at stays where it is.
  const source = shallowRef(first)
  // Planned payments (dated after today) are shown but not counted: see finance.isPlanned.
  const today = localToday()
  const withChoices = (list) => list.map((t) => ({ ...t, category: choices.edits[t.id] ?? t.category, planned: finance.isPlanned(t, today) }))
  const transactions = ref(withChoices(first.transactions))
  // After choices came in from another device (useChoicesSync.js): sort the payments
  // the way they say, and back to the bank's category where they say nothing.
  let fromBank = new Map(first.transactions.map((t) => [t.id, t.category]))
  function refreshCategories() {
    for (const t of transactions.value) {
      const category = choices.edits[t.id] ?? fromBank.get(t.id)
      if (t.category !== category) t.category = category
    }
  }

  // The months you can pick: from the first one with payments up to this month (earlier
  // ones would be empty, as the bank gave nothing that far back). dataMonths have payments.
  // Kept as the same arrays when new data comes, so components showing them update.
  const asOf = computed(() => source.value.asOf)
  const dataMonths = reactive([])
  const months = reactive([])
  function setMonths(data) {
    const thisMonth = source.value.asOf.slice(0, 7)
    dataMonths.splice(0, Infinity, ...[...new Set(data.transactions.map(finance.monthOf))].filter((m) => m <= thisMonth).sort())
    months.splice(0, Infinity, ...finance.monthsBetween(dataMonths[0] ?? thisMonth, thisMonth))
  }
  setMonths(first)
  const view = reactive({
    mode: 'latest', // the front page; or 'payments', 'stats', 'bills' or 'saved'
    billsPart: 'bills', // on the Bills page: 'bills' or 'subscriptions'
    account: 'all',
    month: months.at(-1),
    direction: 'out',
    categories: [], // the category filter: payments in any of these (empty: all)
    type: 'all',
    search: '',
    sort: 'new',
    group: 'date',
    from: months.at(-1), // the first month shown; `month` is the last (the same for one month)
    budgetYear: +first.asOf.slice(0, 4), // the Budget tab's year
  })

  // The cards and wallets each account pays for, read from its payments (src/lib/cards.js).
  const bankCards = computed(() => cardsByAccount(source.value.transactions))
  const cards = computed(() => withTypedDigits(bankCards.value, choices.cardDigits))
  // Accounts with your own names where you gave one (bankName keeps the bank's).
  const accounts = computed(() => [
    { id: 'all', name: 'All accounts', balance: source.value.accounts.reduce((s, a) => s + a.balance, 0) },
    ...source.value.accounts.map((a) => ({ ...a, name: choices.names[a.id] ?? a.name, bankName: a.name, cards: cards.value[a.id] ?? [] })),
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

  // Payments saved for later (the Saved page), newest saved first. A mark finds its
  // payment by id, or by what it is when the bank changed the id; payment is null if gone.
  const savedList = computed(() =>
    resolveMarks(choices.saved, transactions.value).sort((a, b) => b.mark.savedAt.localeCompare(a.mark.savedAt)),
  )
  const savedIds = computed(() => new Set(savedList.value.filter((r) => r.payment).map((r) => r.payment.id)))
  const isSaved = (id) => savedIds.value.has(id)
  function savePayment(id) {
    const t = paymentById(id)
    if (!t || isSaved(id)) return
    choices.saved.push({ ...markFor(t), name: t.name, amount: t.amount, account: t.account, savedAt: new Date().toISOString() })
  }
  const unsavePayment = (id) => (choices.saved = withoutMark(choices.saved, transactions.value, id))
  // Undo: put a mark back as it was.
  const restoreSaved = (mark) => choices.saved.push({ ...mark })
  // A saved payment that is gone from the bank's data, by its mark.
  const forgetSaved = (mark) => (choices.saved = choices.saved.filter((m) => !(m.id === mark.id && m.savedAt === mark.savedAt)))
  // Every payment with the same name and direction, newest first.
  function samePayee(t) {
    const list = transactions.value
      .filter((u) => u.name === t.name && Boolean(u.transferTo) === Boolean(t.transferTo) && (u.amount < 0) === (t.amount < 0))
      .sort((a, b) => b.date.localeCompare(a.date))
    return { count: list.length, total: finance.total(list), others: list.filter((u) => u.id !== t.id).slice(0, 5) }
  }

  // An empty name, or the bank's own, goes back to the bank's name.
  function setAccountName(id, name) {
    const original = source.value.accounts.find((a) => a.id === id)?.name
    if (original === undefined) return
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!clean || clean === original) delete choices.names[id]
    else choices.names[id] = clean
  }

  // The last four digits of a card, typed by you (src/lib/cards.js). Empty forgets them.
  // Returns false for anything but four digits or nothing.
  function setCardDigits(keys, digits) {
    const clean = String(digits ?? '').replace(/\s+/g, '')
    if (clean && !/^\d{4}$/.test(clean)) return false
    for (const key of [].concat(keys)) {
      if (clean) choices.cardDigits[key] = clean
      else delete choices.cardDigits[key]
      // A Visa/Dankort also uses digits typed while it showed as "Dankort" or "Visa".
      if (!clean && key.endsWith('|Visa/Dankort')) {
        for (const m of ['Dankort', 'Visa']) delete choices.cardDigits[key.replace(/Visa\/Dankort$/, m)]
      }
    }
    return true
  }

  const isRange = computed(() => view.from !== view.month)
  const monthList = computed(() => finance.selectRange(transactions.value, view.from, view.month, view.account))
  const summary = computed(() => finance.summarise(finance.counted(monthList.value)))
  // Comparisons with the month before are for a single month only.
  const previousMonth = computed(() => (isRange.value ? undefined : months[months.indexOf(view.month) - 1]))
  // While a month is still going, compare it with the same days of the month before.
  const soFar = computed(() => finance.daysSoFar(view.month, source.value.asOf))
  const previousSummary = computed(() => {
    if (!previousMonth.value) return null
    const list = finance.select(transactions.value, previousMonth.value, view.account)
    return finance.summarise(finance.counted(soFar.value ? finance.upToDay(list, soFar.value) : list))
  })
  const unsorted = computed(() =>
    monthList.value.filter((t) => !t.transferTo && t.category === UNSORTED),
  )
  // Which payments a category is offered for, and changing it (at least one side).
  const showFor = (name) => choices.showFor[name] ?? 'both'
  const showsFor = (name, dir) => finance.showsFor(choices.showFor[name], dir)
  function setShowFor(name, value) {
    if (choices.categories.includes(name) && ['out', 'in', 'both'].includes(value)) choices.showFor[name] = value
  }
  // The sidebar lists the categories shown for this direction, and any other one
  // that has money in it, so the amounts always add up.
  const categoryRows = computed(() =>
    finance
      .categoryTotals(finance.counted(monthList.value), choices.categories, view.direction)
      .filter((r) => r.value > 0 || r.name === UNSORTED || showsFor(r.name, view.direction)),
  )

  const visible = computed(() => {
    const needle = view.search.trim().toLowerCase()
    const list = monthList.value.filter((t) => {
      if (view.type !== 'all' && finance.kind(t) !== view.type) return false
      if (view.categories.length) {
        if (t.transferTo || !view.categories.includes(t.category)) return false
        // "Needs sorting" covers both directions; other categories follow the sidebar.
        if (t.category !== UNSORTED && finance.direction(t) !== view.direction) return false
      }
      // The bank's own wording too: it often holds text the tidied name leaves out.
      return `${t.name} ${t.bankText ?? ''} ${t.method ?? ''} ${t.category ?? ''} ${choices.notes[t.id] ?? ''}`.toLowerCase().includes(needle)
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
    const entries = [...map].map(([key, items]) => ({ key, items, sum: finance.total(finance.counted(items)) }))
    if (view.group === 'cat') {
      const order = [UNSORTED, ...choices.categories, TRANSFERS]
      entries.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    }
    // Over several months, the day list gets a marker where each month starts.
    if (isRange.value && view.group === 'date' && ['new', 'old'].includes(view.sort)) {
      let last = null
      for (const e of entries) {
        const month = e.key.slice(0, 7)
        if (month === last) continue
        last = month
        const items = visible.value.filter((t) => finance.monthOf(t) === month)
        e.monthStart = { month, count: items.length, sum: finance.total(finance.counted(items)) }
      }
    }
    return entries
  })

  const stats = computed(() =>
    finance.statistics(finance.counted(transactions.value), {
      months, from: view.from, to: view.month, account: view.account, categories: choices.categories, soFar: soFar.value,
    }),
  )

  const comingUp = computed(() =>
    // The bank's planned payments are what it has scheduled; our estimate fills in the rest.
    finance.upcoming({
      ...source.value,
      transactions: finance.counted(transactions.value),
      scheduled: [...(source.value.scheduled ?? []), ...transactions.value.filter((t) => t.planned)],
    }, view.account),
  )
  const outlook = computed(() => finance.forecast(account.value.balance, comingUp.value))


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

  const categories = choices.categories // one list for money in and out
  // Categories offered for a payment: those shown for its direction, plus its own.
  const optionsFor = (t) => {
    const dir = finance.direction(t)
    return [UNSORTED, ...choices.categories.filter((c) => c === t.category || showsFor(c, dir))]
  }

  function setCategory(t, category) {
    t.category = category
    choices.edits[t.id] = category
  }

  // Returns null if nothing changed, otherwise what happened and how to reverse it.
  function categorise(id, category) {
    const target = transactions.value.find((t) => t.id === id)
    if (!target || target.transferTo || target.category === category) return null
    if (category !== UNSORTED && !choices.categories.includes(category)) return { error: `There is no category called "${category}".` }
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
    const taken = [...choices.categories, UNSORTED, TRANSFERS]
    if (taken.some((c) => c.toLowerCase() === clean.toLowerCase())) return false
    choices.categories.push(clean)
    choices.showFor[clean] = view.direction // the side you added it on; change it by right-click
    return true
  }

  // Suggested categories for payments that need sorting, in every month and account.
  const suggestions = computed(() =>
    suggestCategories(transactions.value, { categories: choices.categories, showsFor, dismissed: choices.dismissed }),
  )
  // Sorts the payments of these suggestions; returns how many, and how to reverse it.
  function applySuggestions(list) {
    const before = []
    for (const g of list) {
      for (const id of g.ids) {
        const t = transactions.value.find((u) => u.id === id)
        if (!t || t.transferTo || t.category !== UNSORTED) continue
        before.push([t, t.category])
        setCategory(t, g.category)
      }
    }
    return { count: before.length, undo: () => before.forEach(([t, old]) => setCategory(t, old)) }
  }
  // "Skip": that suggestion is not made again. Returns how to undo the skip.
  function dismissSuggestion(key) {
    if (!choices.dismissed.includes(key)) choices.dismissed.push(key)
    return () => {
      const i = choices.dismissed.indexOf(key)
      if (i >= 0) choices.dismissed.splice(i, 1)
    }
  }

  // How many payments (in every month) have this category.
  const categoryUse = (name) => transactions.value.filter((t) => !t.transferTo && t.category === name).length

  // Deletes a category. Its payments move to `moveTo` (another category, or "Needs
  // sorting"), and so do saved choices for payments not loaded now.
  function removeCategory(name, moveTo = UNSORTED) {
    const list = choices.categories
    if (!list.includes(name)) return false
    const target = moveTo !== name && list.includes(moveTo) ? moveTo : UNSORTED
    for (const t of transactions.value) if (!t.transferTo && t.category === name) setCategory(t, target)
    for (const [id, c] of Object.entries(choices.edits)) if (c === name) choices.edits[id] = target
    list.splice(list.indexOf(name), 1)
    delete choices.colors.categories[name]
    delete choices.showFor[name]
    view.categories = view.categories.filter((c) => c !== name)
    return true
  }

  // Renames a category everywhere: its payments, saved choices and colour.
  // Returns an error message when the name can't be used.
  function renameCategory(name, wanted) {
    const list = choices.categories
    const i = list.indexOf(name)
    const clean = String(wanted ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)
    if (i < 0 || !clean || clean === name) return null
    const taken = [...list, UNSORTED, TRANSFERS].filter((c) => c !== name)
    if (taken.some((c) => c.toLowerCase() === clean.toLowerCase())) return 'That category already exists.'
    for (const t of transactions.value) if (!t.transferTo && t.category === name) setCategory(t, clean)
    renameInBudget(choices.budget, name, clean)
    for (const [id, c] of Object.entries(choices.edits)) if (c === name) choices.edits[id] = clean
    list.splice(i, 1, clean)
    const color = choices.colors.categories[name]
    delete choices.colors.categories[name]
    if (color) choices.colors.categories[clean] = color
    choices.showFor[clean] = choices.showFor[name] ?? 'both'
    delete choices.showFor[name]
    view.categories = view.categories.map((c) => (c === name ? clean : c))
    return null
  }

  // A new order for the categories (same names, new order).
  // The sidebar may show only some categories: they swap among their own places and
  // the hidden ones stay where they are.
  function setCategoryOrder(names) {
    const list = choices.categories
    if (new Set(names).size !== names.length || !names.every((n) => list.includes(n))) return
    const slots = list.map((n, i) => (names.includes(n) ? i : -1)).filter((i) => i >= 0)
    slots.forEach((slot, k) => (list[slot] = names[k]))
  }

  function pickAccount(id) {
    view.account = id
    view.categories = []
  }
  // Moves the month (or the whole range, keeping its length) one month back or on.
  function stepMonth(step) {
    const from = months[months.indexOf(view.from) + step]
    const to = months[months.indexOf(view.month) + step]
    if (from && to) Object.assign(view, { from, month: to })
  }
  // Shows the months from `a` to `b` (in either order); one month when they are the same.
  function setRange(a, b = a) {
    if (!months.includes(a) || !months.includes(b)) return
    const [from, to] = a <= b ? [a, b] : [b, a]
    Object.assign(view, { from, month: to })
  }
  function toggleDirection() {
    view.direction = view.direction === 'out' ? 'in' : 'out'
    view.categories = []
  }
  // A click shows only that category (or, clicked again, all). With `add` (shift-click)
  // it joins or leaves the categories already shown.
  function filterCategory(name, add = false) {
    const list = view.categories
    if (add) view.categories = list.includes(name) ? list.filter((c) => c !== name) : [...list, name]
    else view.categories = list.length === 1 && list[0] === name ? [] : [name]
    view.type = 'all'
  }
  function setCategoryFilter(names) {
    view.categories = [...names]
    if (names.length) view.type = 'all'
  }
  function filterType(type) {
    view.type = type
    view.categories = []
  }

  // Savings goals: a name and an amount per account; the account's balance is the progress.
  const goalFor = (id) => choices.goals[id] ?? null
  function setGoal(id, { name, target }) {
    const amount = Math.round(Number(target))
    if (!source.value.accounts.some((a) => a.id === id) || !(amount > 0)) return
    choices.goals[id] = { name: String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), target: amount }
  }
  const removeGoal = (id) => delete choices.goals[id]

  // Bills (the Bills page; src/lib/bills.js). Regular ones are found in your payments up
  // to the newest day of your bank's data; the ones you add count from today.
  const billsFor = (account) =>
    billsOverview({
      transactions: transactions.value,
      scheduled: source.value.scheduled ?? [],
      asOf: source.value.asOf,
      today,
      added: Object.entries(choices.bills).map(([id, b]) => ({ ...b, id })),
      handled: choices.billsHandled,
      fixes: choices.billFixes,
      stopped: choices.billsStopped,
      notBills: choices.notBills,
      account,
    })
  const bills = computed(() => billsFor(view.account))
  // Late bills on any account, for the Bills tab.
  const billsLate = computed(() => (view.account === 'all' ? bills.value : billsFor('all')).attention.length)
  const billAccounts = () => source.value.accounts.map((a) => a.id)
  // Adds a bill, or changes one (with `id`). Returns { error } when it can't be used.
  function saveBill(input, id = null) {
    const old = id ? choices.bills[id] : null
    const { bill, error } = cleanBill({ ...old, ...input }, { today, accounts: billAccounts() })
    if (error) return { error }
    if (old) bill.paidOn = old.paidOn ?? null
    choices.bills[id ?? `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`] = bill
    return {}
  }
  // Each of these returns how to undo it.
  function removeBill(id) {
    const old = choices.bills[id]
    delete choices.bills[id]
    return () => old && (choices.bills[id] = old)
  }
  function setBillPaid(id, paidOn) {
    const b = choices.bills[id]
    if (!b) return () => {}
    const before = b.paidOn ?? null
    choices.bills[id] = { ...b, paidOn }
    return () => choices.bills[id] && (choices.bills[id] = { ...choices.bills[id], paidOn: before })
  }
  // "Not this payment": the bill looks for another one (or counts as unpaid).
  function notBillPayment(id, paymentId) {
    const b = choices.bills[id]
    if (!b) return () => {}
    choices.bills[id] = { ...b, notIds: [...(b.notIds ?? []), paymentId] }
    return () => choices.bills[id] && (choices.bills[id] = { ...choices.bills[id], notIds: (choices.bills[id].notIds ?? []).filter((p) => p !== paymentId) })
  }
  const toggleIn = (list, item) => {
    if (!list.includes(item)) list.push(item)
    return () => {
      const i = list.indexOf(item)
      if (i >= 0) list.splice(i, 1)
    }
  }
  const notABill = (key) => toggleIn(choices.notBills, key)
  // Stopped (cancelled, ended): gone until you pay it regularly again (see regularBills).
  function stopBill(key) {
    const before = choices.billsStopped[key]
    choices.billsStopped[key] = source.value.asOf
    return () => (before ? (choices.billsStopped[key] = before) : delete choices.billsStopped[key])
  }
  // Bills you hid (Not a bill or Stopped) on the account shown, to bring back.
  const hiddenBills = computed(() =>
    [
      ...choices.notBills.map((key) => ({ key, reason: 'not' })),
      ...Object.entries(choices.billsStopped).map(([key, since]) => ({ key, reason: 'stopped', since })),
    ]
      .map((h) => ({ ...h, account: h.key.slice(0, h.key.indexOf('|')), name: h.key.slice(h.key.indexOf('|') + 1) }))
      .filter((h) => view.account === 'all' || h.account === view.account)
      .sort((a, b) => a.name.localeCompare(b.name)),
  )
  function unhideBill(key) {
    const wasNot = choices.notBills.includes(key)
    const since = choices.billsStopped[key]
    choices.notBills = choices.notBills.filter((k) => k !== key)
    delete choices.billsStopped[key]
    return () => {
      if (wasNot && !choices.notBills.includes(key)) choices.notBills.push(key)
      if (since) choices.billsStopped[key] = since
    }
  }
  // Subscriptions (the other part of the Bills page; src/lib/subscriptions.js).
  const subscriptions = computed(() =>
    subscriptionsOverview({
      transactions: transactions.value,
      scheduled: source.value.scheduled ?? [],
      asOf: source.value.asOf,
      handled: choices.billsHandled,
      fixes: choices.billFixes,
      stopped: choices.billsStopped,
      notBills: choices.notBills,
      marks: choices.subscriptions,
      categories: choices.categories,
      account: view.account,
    }),
  )
  // "This is a subscription" ('yes'), "Not a subscription" ('no'), or back to our guess (null).
  function markSubscription(key, answer) {
    const before = choices.subscriptions[key]
    if (answer) choices.subscriptions[key] = answer
    else delete choices.subscriptions[key]
    return () => (before ? (choices.subscriptions[key] = before) : delete choices.subscriptions[key])
  }
  // The round picture for a payee (src/lib/pictures.js): your choice, else a known logo,
  // else (with `{ lookup: true }`) a guess on Logo.dev.
  const shops = computed(() => shopPayees(transactions.value))
  const pictureFor = (name, options) => pictureOf(name, choices.pictures, { ...options, shops: shops.value })
  // Choose { logo }, { image } or { letters: true } for every payment with this name, or
  // null to go back to our guess. Returns an undo, or null when the picture can't be used.
  function setPicture(name, value) {
    const key = payeeKey(name)
    if (!key) return null
    const clean = value?.letters ? { letters: true } : value ? cleanPicture(value) : null
    if (value && !clean) return null
    const before = choices.pictures[key]
    if (clean) choices.pictures[key] = clean
    else delete choices.pictures[key]
    return () => (before ? (choices.pictures[key] = before) : delete choices.pictures[key])
  }
  const regularPaid = (key, round) => toggleIn(choices.billsHandled, `${key}|${round}`)
  // The real amount and pay-by date of a regular bill, from the bill itself. Null goes back
  // to our guess. Returns { error } when they can't be used, else { undo }.
  function fixRegularBill(key, round, input) {
    const mark = `${key}|${round}`
    const before = choices.billFixes[mark] ?? null
    if (input) {
      const { bill, error } = cleanBill({ name: 'bill', ...input }, { today })
      if (error) return { error }
      choices.billFixes[mark] = { amount: bill.amount, due: bill.due }
    } else delete choices.billFixes[mark]
    return { undo: () => (before ? (choices.billFixes[mark] = before) : delete choices.billFixes[mark]) }
  }

  // Newer data from the bank. Your choices are applied again; a new month (the data now
  // reaching into it) moves the view along if you were on the newest month.
  function replaceData(next) {
    const wasLatest = view.month === months.at(-1)
    fromBank = new Map(next.transactions.map((t) => [t.id, t.category]))
    source.value = next
    transactions.value = withChoices(next.transactions)
    setMonths(next)
    if (wasLatest && view.month !== months.at(-1)) {
      const single = view.from === view.month
      view.month = months.at(-1)
      if (single) view.from = view.month
    }
  }

  // The Budget tab (BudgetView.vue): one budget for all accounts, seen per account.
  const budget = computed(() => budgetTable({
    payments: transactions.value, accounts: source.value.accounts, categories: choices.categories, showFor: choices.showFor,
    account: view.account, year: view.budgetYear, asOf: asOf.value, budget: choices.budget, skip: choices.budgetSkip,
  }))
  function setBudget(key, value) {
    if (value === null || value === undefined) delete choices.budget[key]
    else choices.budget[key] = value
  }
  const leftOutOfBudget = (id) => choices.budgetSkip.includes(id)
  // Leave a payment out of the budget, or count it again. Returns how to undo it.
  function leaveOutOfBudget(id, out = true) {
    const was = leftOutOfBudget(id)
    if (out && !was) choices.budgetSkip.push(id)
    if (!out && was) choices.budgetSkip.splice(choices.budgetSkip.indexOf(id), 1)
    return () => leaveOutOfBudget(id, was)
  }

  return {
    choices, refreshCategories, replaceData,
    asOf, view, months, dataMonths, accounts, account, accountName,
    summary, soFar, previousMonth, previousSummary, unsorted, categoryRows, groups, stats,
    comingUp, outlook, categories, optionsFor, categorise, addCategory, removeCategory, renameCategory, categoryUse, setCategoryOrder, showFor, setShowFor,
    pickAccount, stepMonth, setRange, isRange, toggleDirection, filterCategory, setCategoryFilter, filterType,
    accountColor, categoryColor, setAccountColor, setCategoryColor, setAccountName, setCardDigits,
    noteFor, setNote, paymentById, samePayee, allPayments: transactions,
    savedList, savedIds, isSaved, savePayment, unsavePayment, forgetSaved, restoreSaved,
    suggestions, applySuggestions, dismissSuggestion,
    customColors, addCustomColor, removeCustomColor,
    goalFor, setGoal, removeGoal,
    bills, billsLate, saveBill, removeBill, setBillPaid, notBillPayment, notABill, stopBill, hiddenBills, unhideBill, regularPaid, fixRegularBill, subscriptions, markSubscription, pictureFor, setPicture,
    sortedByYou: computed(() => new Set(Object.keys(choices.edits))),
    budget, setBudget, leftOutOfBudget, leaveOutOfBudget,
    statsLayout: computed(() => choices.statsLayout),
    setStatsLayout: (layout) => (choices.statsLayout = layout),
  }
}
