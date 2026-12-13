<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { colorVar } from '../lib/colors.js'
import { UNSORTED } from '../lib/finance.js'
import AppIcon from './AppIcon.vue'

// The category picker for a payment: each category with its colour as a small dot,
// like ReUI's "select with coloured bullets" (c-select-17). From the keyboard: Enter,
// Space or the arrows open it; arrows, Home/End and letters move; Enter picks; Escape
// closes. A letter never changes the category without the list open.
const props = defineProps({
  value: { type: String, required: true },
  options: { type: Array, required: true }, // category names
  colorOf: { type: Function, required: true }, // name -> colour or null
  label: { type: String, required: true }, // for screen readers
  size: { type: String, default: 'sm' }, // 'sm' in the list, 'md' in the details panel
})
const emit = defineEmits(['change'])

const id = `csel-${Math.random().toString(36).slice(2, 9)}`
const open = ref(false)
const active = ref(0) // the highlighted option while open
const trigger = ref(null)
const list = ref(null)
const pos = ref({})

const need = computed(() => props.value === UNSORTED)
const dot = (name) => (name === UNSORTED ? { sorting: true } : props.colorOf(name) ? { background: colorVar(props.colorOf(name)) } : { none: true })

async function place() {
  await nextTick()
  if (!trigger.value || !list.value) return
  const r = trigger.value.getBoundingClientRect()
  const h = list.value.offsetHeight
  const below = innerHeight - r.bottom - 8
  const up = below < Math.min(h, 240) && r.top > below
  pos.value = {
    left: `${Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 180) - 8))}px`,
    minWidth: `${Math.max(r.width, 180)}px`,
    maxHeight: `${Math.max(120, (up ? r.top : below) - 12)}px`,
    ...(up ? { bottom: `${innerHeight - r.top + 4}px` } : { top: `${r.bottom + 4}px` }),
  }
}
async function show(at = props.options.indexOf(props.value)) {
  open.value = true
  active.value = Math.max(0, at)
  await place()
  scrollActive()
}
function hide(refocus = true) {
  if (!open.value) return
  open.value = false
  if (refocus) trigger.value?.focus()
}
function choose(name) {
  hide()
  if (name !== props.value) emit('change', name)
}
function scrollActive() {
  nextTick(() => list.value?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }))
}
function move(to) {
  active.value = Math.max(0, Math.min(props.options.length - 1, to))
  scrollActive()
}

// Typing letters jumps to the next category starting with them.
let typed = ''
let typedTimer
function typeAhead(key) {
  clearTimeout(typedTimer)
  typed += key.toLowerCase()
  typedTimer = setTimeout(() => (typed = ''), 600)
  const start = active.value + (typed.length === 1 ? 1 : 0)
  const n = props.options.length
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n
    if (props.options[i].toLowerCase().startsWith(typed)) return move(i)
  }
}

function onKey(e) {
  const k = e.key
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) {
      e.preventDefault()
      show()
    } else if (k.length === 1 && k !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // Opens the list at the match, rather than changing the category (and every
      // payment with the same name) without you seeing it.
      show().then(() => typeAhead(k))
    }
    return
  }
  if (k === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    return hide()
  }
  if (k === 'Tab') return hide(false)
  if (k === 'Enter' || k === ' ') {
    e.preventDefault()
    return choose(props.options[active.value])
  }
  const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }
  if (k in steps) {
    e.preventDefault()
    return move(active.value + steps[k])
  }
  if (k === 'Home' || k === 'End') {
    e.preventDefault()
    return move(k === 'Home' ? 0 : props.options.length - 1)
  }
  if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) typeAhead(k)
}

function onPointer(e) {
  if (!list.value?.contains(e.target) && !trigger.value?.contains(e.target)) hide(false)
}
const onMove = (e) => {
  if (!list.value?.contains(e.target)) hide(false)
}
// Phones resize the page when the address bar slides in or out, often in the middle of
// scrolling the list: only a change of width (turning the phone, a narrower window)
// closes it.
let width = innerWidth
function onResize() {
  if (innerWidth !== width) hide(false)
  else place()
}
// With a mouse, pressing in the list must not take the focus from the select; with a
// finger, the press has to stay free so the list can scroll.
function keepFocus(e) {
  if (e.pointerType === 'mouse') e.preventDefault()
}
function listen(on) {
  const m = on ? 'addEventListener' : 'removeEventListener'
  document[m]('pointerdown', onPointer, true)
  window[m]('scroll', onMove, true)
  window[m]('resize', onResize)
  width = innerWidth
}
// Stay under the select if it moves while open (e.g. the details panel sliding in).
let frame = 0
let last = ''
function follow() {
  const r = trigger.value?.getBoundingClientRect()
  const key = r ? `${r.left},${r.top},${r.width}` : ''
  if (key !== last) {
    last = key
    place()
  }
  frame = requestAnimationFrame(follow)
}
watch(open, (on) => {
  listen(on)
  cancelAnimationFrame(frame)
  last = ''
  if (on) frame = requestAnimationFrame(follow)
})
onUnmounted(() => {
  listen(false)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <button
    ref="trigger" type="button" class="csel" :class="[size, { need, open }]" role="combobox"
    aria-haspopup="listbox" :aria-expanded="open" :aria-controls="`${id}-list`" :aria-label="label"
    :aria-activedescendant="open ? `${id}-${active}` : undefined"
    @click.stop="open ? hide() : show()" @keydown="onKey"
  >
    <span class="csel-value"><i class="dot" :class="dot(value)" :style="dot(value).background ? { background: dot(value).background } : null"></i><span>{{ value }}</span></span>
    <AppIcon name="switcher" />
  </button>
  <Teleport to="body">
    <ul
      v-if="open" :id="`${id}-list`" ref="list" class="csel-list" role="listbox" :aria-label="label" :style="pos"
      @pointerdown="keepFocus"
    >
      <li
        v-for="(name, i) in options" :id="`${id}-${i}`" :key="name" role="option" :aria-selected="name === value"
        :data-active="i === active" @pointermove="$event.pointerType === 'mouse' && (active = i)" @click="choose(name)"
      >
        <i class="dot" :class="dot(name)" :style="dot(name).background ? { background: dot(name).background } : null"></i>
        <span>{{ name }}</span>
        <AppIcon v-if="name === value" name="check" class="csel-check" />
      </li>
    </ul>
  </Teleport>
</template>
