<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { colorVar } from '../lib/colors.js'
import { UNSORTED } from '../lib/finance.js'
import AppIcon from './AppIcon.vue'

// The filter row above the payments, like ReUI's filters: "Category", "is any of",
// "Shopping, Groceries", "×". Its value (or "Filter" when nothing is filtered) opens a
// list where each category can be ticked on or off; the list stays open while you tick.
// Keyboard: arrows, Home/End move; Enter or Space ticks; Escape closes.
const props = defineProps({
  selected: { type: Array, required: true }, // category names filtered to
  options: { type: Array, required: true }, // category names that can be picked
  colorOf: { type: Function, required: true }, // name -> colour or null
})
const emit = defineEmits(['change'])

const id = `cflt-${Math.random().toString(36).slice(2, 9)}`
const open = ref(false)
const active = ref(0)
const trigger = ref(null)
const list = ref(null)
const pos = ref({})

// Picked categories stay in the list even if the sidebar no longer shows them.
const all = computed(() => [...props.options, ...props.selected.filter((n) => !props.options.includes(n))])
const value = computed(() => (props.selected.length <= 2 ? props.selected.join(', ') : `${props.selected.length} categories`))
const dot = (name) => (name === UNSORTED ? { sorting: true } : props.colorOf(name) ? { background: colorVar(props.colorOf(name)) } : { none: true })

async function place() {
  await nextTick()
  if (!trigger.value || !list.value) return
  const r = trigger.value.getBoundingClientRect()
  const below = innerHeight - r.bottom - 8
  const up = below < Math.min(list.value.offsetHeight, 240) && r.top > below
  pos.value = {
    left: `${Math.max(8, Math.min(r.left, innerWidth - 220 - 8))}px`,
    minWidth: '220px',
    maxHeight: `${Math.max(120, (up ? r.top : below) - 12)}px`,
    ...(up ? { bottom: `${innerHeight - r.top + 4}px` } : { top: `${r.bottom + 4}px` }),
  }
}
async function show() {
  open.value = true
  active.value = 0
  await place()
}
function hide(refocus = true) {
  if (!open.value) return
  open.value = false
  if (refocus) trigger.value?.focus()
}
function toggle(name) {
  const on = props.selected.includes(name)
  emit('change', on ? props.selected.filter((n) => n !== name) : [...props.selected, name])
}
function move(to) {
  active.value = Math.max(0, Math.min(all.value.length - 1, to))
  nextTick(() => list.value?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }))
}
function onKey(e) {
  const k = e.key
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp'].includes(k)) {
      e.preventDefault()
      show()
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
    return toggle(all.value[active.value])
  }
  const steps = { ArrowDown: 1, ArrowUp: -1 }
  if (k in steps) {
    e.preventDefault()
    return move(active.value + steps[k])
  }
  if (k === 'Home' || k === 'End') {
    e.preventDefault()
    move(k === 'Home' ? 0 : all.value.length - 1)
  }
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
watch(open, listen)
// The chip changes width as categories are ticked: keep the list under it.
watch(() => props.selected, () => open.value && place())
onUnmounted(() => listen(false))
</script>

<template>
  <div class="cflt">
    <div v-if="selected.length" class="cflt-chip">
      <span class="dim">Category</span><span class="dim">{{ selected.length === 1 ? 'is' : 'is any of' }}</span>
      <button
        ref="trigger" type="button" class="cflt-value" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="`${id}-list`"
        :aria-label="`Filtered to ${selected.join(', ')}. Change categories`" :aria-activedescendant="open ? `${id}-${active}` : undefined"
        @click.stop="open ? hide() : show()" @keydown="onKey"
      >
        <i v-for="name in selected.slice(0, 3)" :key="name" class="dot" :class="dot(name)" :style="dot(name).background ? { background: dot(name).background } : null"></i>
        <span>{{ value }}</span>
      </button>
      <button type="button" class="cflt-x" aria-label="Remove filter" @click="emit('change', [])"><AppIcon name="close" /></button>
    </div>
    <button
      v-else ref="trigger" type="button" class="cflt-add" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="`${id}-list`"
      :aria-activedescendant="open ? `${id}-${active}` : undefined" title="Show only some categories (or shift-click them in the sidebar)"
      @click.stop="open ? hide() : show()" @keydown="onKey"
    ><AppIcon name="filter" /> Filter</button>
  </div>
  <Teleport to="body">
    <ul
      v-if="open" :id="`${id}-list`" ref="list" class="csel-list" role="listbox" aria-multiselectable="true"
      aria-label="Categories to show" :style="pos" @pointerdown="keepFocus"
    >
      <li
        v-for="(name, i) in all" :id="`${id}-${i}`" :key="name" role="option" :aria-selected="selected.includes(name)"
        :data-active="i === active" @pointermove="$event.pointerType === 'mouse' && (active = i)" @click="toggle(name)"
      >
        <i class="dot" :class="dot(name)" :style="dot(name).background ? { background: dot(name).background } : null"></i>
        <span>{{ name }}</span>
        <AppIcon v-if="selected.includes(name)" name="check" class="csel-check" />
      </li>
    </ul>
  </Teleport>
</template>
