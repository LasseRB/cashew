import { reactive, watch } from 'vue'

// Settings for how the app behaves, kept in this browser (Settings → App settings).
const KEY = 'lebank-app-settings'
let settings = null

export function useAppSettings() {
  if (settings) return settings
  let saved = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) || {}
  } catch {
    // Storage blocked or damaged: the defaults.
  }
  settings = reactive({
    // Latest: keep payments that need a category until you sort them or mark them as seen,
    // instead of forgetting them at your next login like the rest.
    keepUnsorted: saved.keepUnsorted === true,
    // Light or dark: 'light', 'dark' or 'system' (follow your computer or phone).
    theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system',
    // Statistics: "Your money over time" folded up to one line.
    balanceFolded: saved.balanceFolded === true,
    // Notes on the app: a button to point at anything and write what should change
    // (FeedbackLayer.vue).
    notesOn: saved.notesOn === true,
    // Payees the app has no logo for: look for the shop's logo on Logo.dev (src/lib/logoDev.js).
    shopLogos: saved.shopLogos !== false,
  })
  applyTheme(settings.theme)
  watch(() => settings.theme, applyTheme)
  watch(settings, (value) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(value))
    } catch {
      // Works, just won't be remembered.
    }
  })
  return settings
}

// Sets the theme on <html> (styles.css reads data-theme); none follows your system.
export function applyTheme(theme) {
  const root = document.documentElement
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme
  else delete root.dataset.theme
}
