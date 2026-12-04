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
  })
  watch(settings, (value) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(value))
    } catch {
      // Works, just won't be remembered.
    }
  })
  return settings
}
