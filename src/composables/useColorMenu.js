import { inject, provide, reactive } from 'vue'

const KEY = Symbol('colorMenu')

// One colour menu for the whole page. Anything can open it, by right-click or a
// button, for whatever it colours: openColorMenu(event, { label, value, onPick }).
// Accounts also pass rename: { value, original, onRename } to get a Name field.
// Categories also pass remove: { name, count, options, onRemove(moveTo) } to get Delete,
// and show: { value: 'out' | 'in' | 'both', onChange(value) } for where they are offered.
export function provideColorMenu() {
  const state = reactive({ open: false, x: 0, y: 0, label: '', value: null, onPick: null, rename: null, remove: null, show: null, returnTo: null })

  function open(event, { label, value, onPick, rename = null, remove = null, show = null }) {
    event.preventDefault()
    let { clientX: x, clientY: y } = event
    // From a button or the keyboard's menu key: open under the element instead.
    if (event.type !== 'contextmenu' || (!x && !y)) {
      const r = event.currentTarget.getBoundingClientRect()
      x = r.left
      y = r.bottom + 6
    }
    Object.assign(state, { open: true, x, y, label, value, onPick, rename, remove, show, returnTo: document.activeElement })
  }
  function close() {
    if (!state.open) return
    state.open = false
    state.returnTo?.focus?.()
  }
  function pick(color) {
    state.onPick?.(color)
    close()
  }

  provide(KEY, open)
  return { state, close, pick }
}

export const useColorMenu = () => inject(KEY)
