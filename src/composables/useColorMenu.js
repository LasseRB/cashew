import { inject, provide, reactive } from 'vue'

const KEY = Symbol('colorMenu')

// One colour menu for the whole page. Anything can open it, by right-click or a
// button, for whatever it colours: openColorMenu(event, { label, value, onPick }).
// Accounts also pass rename: { value, original, onRename } to get a Name field.
// Categories also pass remove: { name, count, options, onRemove(moveTo) } to get Delete,
// and show: { value: 'out' | 'in' | 'both', onChange(value) } for where they are offered.
// Payments pass actions: [{ label, icon, run }] (Save for later) shown on top, and
// colors: false when there is nothing to colour.
// `extra(x, y)` gives actions every right-click menu ends with (Add a note here), for the
// spot that was right-clicked; it is left out when the menu opens from a button.
export function provideColorMenu({ extra = null } = {}) {
  const state = reactive({ open: false, x: 0, y: 0, label: '', value: null, onPick: null, rename: null, remove: null, show: null, actions: [], colors: true, returnTo: null })

  function open(event, { label, value = null, onPick = null, rename = null, remove = null, show = null, actions = [], colors = true }) {
    event.preventDefault()
    let { clientX: x, clientY: y } = event
    // From a button or the keyboard's menu key: open under the element instead.
    const clicked = event.type === 'contextmenu' && (x || y)
    if (clicked) actions = [...actions, ...(extra?.(x, y) ?? [])]
    else {
      const r = event.currentTarget.getBoundingClientRect()
      x = r.left
      y = r.bottom + 6
    }
    Object.assign(state, { open: true, x, y, label, value, onPick, rename, remove, show, actions, colors, returnTo: document.activeElement })
  }
  function close() {
    if (!state.open) return
    state.open = false
    state.returnTo?.focus?.()
  }
  function act(action) {
    close()
    action.run()
  }
  function pick(color) {
    state.onPick?.(color)
    close()
  }

  provide(KEY, open)
  return { state, open, close, pick, act }
}

export const useColorMenu = () => inject(KEY)
