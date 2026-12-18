import { reactive, watch } from 'vue'
import { DEFAULT_CATEGORIES, defaultShowFor } from '../lib/finance.js'

// Categories used to be two lists, one for money out and one for money in. They are
// one list now (money-out ones first), so either kind of payment can use any of them.
function savedCategories(saved) {
  if (Array.isArray(saved)) return [...saved]
  if (!saved || typeof saved !== 'object') return [...DEFAULT_CATEGORIES]
  return [...new Set([...(saved.out ?? []), ...(saved.in ?? [])])]
}
// Whether each category is offered for money out, money in or both. Old two-list
// choices keep the side(s) a category was on; otherwise the starting categories get
// their usual side and your own get both.
function savedShowFor(saved, categories) {
  if (saved.showFor && typeof saved.showFor === 'object') return { ...saved.showFor }
  const old = saved.categories && !Array.isArray(saved.categories) ? saved.categories : null
  return Object.fromEntries(
    categories.map((name) => {
      if (!old) return [name, defaultShowFor(name)]
      const out = old.out?.includes(name)
      const inc = old.in?.includes(name)
      return [name, out && inc ? 'both' : inc ? 'in' : 'out']
    }),
  )
}

// The category list, its order and your category choices, kept in this browser.
// Demo and real data use different keys, so made-up choices never mix with real ones.
export function useStoredChoices(KEY = 'lebank-vue-v1') {
  let saved = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) || {}
  } catch {
    // Storage blocked or damaged: start fresh.
  }
  const categories = savedCategories(saved.categories)
  const choices = reactive({
    categories,
    // 'out', 'in' or 'both' per category name: which payments it is offered for.
    showFor: savedShowFor(saved, categories),
    edits: { ...saved.edits },
    // Your own names for accounts, by account id. The bank's name is used otherwise.
    names: { ...saved.names },
    // Last four digits you typed for a card the bank shows no number for, by
    // "account|method" (see cardKey in src/lib/cards.js).
    cardDigits: { ...saved.cardDigits },
    // Your notes on payments, by payment id.
    notes: { ...saved.notes },
    // Colour names chosen for accounts (by id) and categories (by name).
    colors: {
      accounts: { ...saved.colors?.accounts },
      categories: { ...saved.colors?.categories },
      custom: [...(saved.colors?.custom ?? [])], // your own colours from the colour wheel
    },
    // Sorting suggestions you said no to, as "shop→Category" keys (see src/lib/suggest.js).
    dismissed: Array.isArray(saved.dismissed) ? [...saved.dismissed] : [],
    // Payments saved for later (the Saved page): { id, key, date, name, amount, account, savedAt }
    // (see markFor in src/lib/movements.js; name, amount and account show if it is gone).
    saved: Array.isArray(saved.saved) ? [...saved.saved] : [],
    // Savings goals, one per account id: { name, target } (see SavingsGoal.vue).
    goals: saved.goals && typeof saved.goals === 'object' ? { ...saved.goals } : {},
    // Bills you added yourself, by id: { name, amount, due, account, note, addedOn, paidOn,
    // notIds } (see cleanBill in src/lib/bills.js).
    bills: saved.bills && typeof saved.bills === 'object' ? { ...saved.bills } : {},
    // Regular bills you said are not bills ("account|name"), and late ones you paid
    // another way ("account|name|due"; see regularBills in src/lib/bills.js).
    notBills: Array.isArray(saved.notBills) ? [...saved.notBills] : [],
    billsHandled: Array.isArray(saved.billsHandled) ? [...saved.billsHandled] : [],
    // The real amount and pay-by date of a regular bill's round, from the bill itself:
    // { "account|name|round": { amount, due } }.
    // Regular bills you stopped (cancelled, ended), by "account|name": the day you did.
    billsStopped: saved.billsStopped && typeof saved.billsStopped === 'object' ? { ...saved.billsStopped } : {},
    // Your answers on the Subscriptions page, by "account|name": 'yes' (a subscription) or
    // 'no' (not one; see subscriptionsOverview in src/lib/subscriptions.js).
    // Pictures you chose for payees, by payee name in lower case (payeeKey in
    // src/lib/pictures.js): { logo }, { image } (a small data URL) or { letters: true }.
    pictures: saved.pictures && typeof saved.pictures === 'object' ? { ...saved.pictures } : {},
    subscriptions: saved.subscriptions && typeof saved.subscriptions === 'object' ? { ...saved.subscriptions } : {},
    billFixes: saved.billFixes && typeof saved.billFixes === 'object' ? { ...saved.billFixes } : {},
    // Your budget (the Budget tab), by key: headlines, plans per year, typed months, repeats,
    // payments you expect (see src/lib/budget.js). And payments left out of it, by id.
    budget: saved.budget && typeof saved.budget === 'object' ? { ...saved.budget } : {},
    budgetSkip: Array.isArray(saved.budgetSkip) ? [...saved.budgetSkip] : [],
    // Where the statistics cards are: [{ id, x }] in order, or null for the default.
    statsLayout: Array.isArray(saved.statsLayout) ? saved.statsLayout : null,
  })
  watch(
    choices,
    (value) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(value))
      } catch {
        // The app still works; changes just won't survive a reload.
      }
    },
    { deep: true },
  )
  return choices
}
