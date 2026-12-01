import { reactive, watch } from 'vue'
import { DEFAULT_CATEGORIES } from '../lib/finance.js'

// Category lists, their order and your category choices, kept in this browser.
// Demo and real data use different keys, so made-up choices never mix with real ones.
export function useStoredChoices(KEY = 'lebank-vue-v1') {
  let saved = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) || {}
  } catch {
    // Storage blocked or damaged: start fresh.
  }
  const choices = reactive({
    categories: {
      out: [...(saved.categories?.out ?? DEFAULT_CATEGORIES.out)],
      in: [...(saved.categories?.in ?? DEFAULT_CATEGORIES.in)],
    },
    edits: { ...saved.edits },
    // Your own names for accounts, by account id. The bank's name is used otherwise.
    names: { ...saved.names },
    // Your notes on payments, by payment id.
    notes: { ...saved.notes },
    // Colour names chosen for accounts (by id) and categories (by name).
    colors: {
      accounts: { ...saved.colors?.accounts },
      categories: { ...saved.colors?.categories },
      custom: [...(saved.colors?.custom ?? [])], // your own colours from the colour wheel
    },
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
