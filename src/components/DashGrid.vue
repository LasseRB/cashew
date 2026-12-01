<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { bottom, clampWidth, insertAt, merge, pack, readingOrder } from '../lib/layout.js'
import AppIcon from './AppIcon.vue'

// Cards you can drag around by their grip and resize by their right edge. They snap
// to a 12-column grid and move up into open space; on narrow screens they stack,
// dragging changes the order and widths stay as they are.
const props = defineProps({
  cards: { type: Array, required: true }, // default layout: [{ id, label, x, w }] (w out of 12)
  layout: { type: Array, default: null }, // saved: [{ id, x, w }] in order
  gap: { type: Number, default: 16 }, // space between cards, px
  single: Boolean, // always one column (a list you can reorder)
})
const emit = defineEmits(['update:layout'])

const root = ref(null)
const width = ref(0)
const GAP = computed(() => props.gap)
const cols = computed(() => (!props.single && width.value >= 760 ? 12 : 1))
const colW = computed(() => (width.value + GAP.value) / cols.value)
const heights = reactive({})
const ready = ref(false) // no slide-in animation on first load

const order = computed(() => merge(props.cards, props.layout))
const withHeights = (list) => list.map((c) => ({ ...c, h: heights[c.id] ?? 200 }))
const placed = computed(() => pack(withHeights(order.value), cols.value, GAP.value))

const drag = ref(null) // moving a card
const sizing = ref(null) // resizing a card
const preview = computed(() => drag.value?.preview ?? sizing.value?.preview)
const shown = computed(() => (preview.value ? pack(withHeights(preview.value), cols.value, GAP.value) : placed.value))
const at = computed(() => Object.fromEntries(shown.value.map((p) => [p.id, p])))
const height = computed(() => bottom(shown.value, GAP.value))
const labelOf = (id) => props.cards.find((c) => c.id === id)?.label ?? id

const box = (p) => ({ left: p.col * colW.value, width: p.w * colW.value - GAP.value })
function styleFor(id) {
  const p = at.value[id]
  if (!p) return { visibility: 'hidden' }
  const { left, width: w } = box(p)
  const d = drag.value
  const [x, y] = d?.id === id ? [d.left, d.top] : [left, p.top]
  return { width: `${w}px`, transform: `translate(${x}px, ${y}px)` }
}
const placeholder = computed(() => {
  const p = drag.value && at.value[drag.value.id]
  if (!p) return null
  const { left, width: w } = box(p)
  return { width: `${w}px`, height: `${p.h}px`, transform: `translate(${left}px, ${p.top}px)` }
})

function save(list) {
  emit('update:layout', list.map((c) => ({ id: c.id, x: c.x, w: c.w })))
}

// The order and columns if the dragged card were let go at (left, top).
function arrange(d, left, top) {
  const card = order.value.find((c) => c.id === d.id)
  const w = Math.min(card.w, cols.value)
  const col = cols.value === 1 ? 0 : Math.max(0, Math.min(Math.round(left / colW.value), cols.value - w))
  const byId = new Map(order.value.map((c) => [c.id, c]))
  const list = d.others.map((o) => byId.get(o.id))
  list.splice(insertAt(d.others, top, col), 0, cols.value === 1 ? card : { ...card, x: col })
  return list
}

function start(e, id) {
  if (e.button !== 0 || drag.value || sizing.value || props.cards.find((c) => c.id === id)?.fixed) return
  const p = placed.value.find((q) => q.id === id)
  const r = root.value.getBoundingClientRect()
  e.currentTarget.setPointerCapture(e.pointerId)
  drag.value = {
    id,
    pointer: e.pointerId,
    grabX: e.clientX - r.left - p.col * colW.value,
    grabY: e.clientY - r.top - p.top,
    left: p.col * colW.value,
    top: p.top,
    others: readingOrder(placed.value).filter((q) => q.id !== id),
    preview: order.value,
    moved: false,
  }
  window.addEventListener('keydown', escape)
}
function move(e) {
  const d = drag.value
  if (!d || e.pointerId !== d.pointer) return
  const r = root.value.getBoundingClientRect()
  d.left = e.clientX - r.left - d.grabX
  d.top = e.clientY - r.top - d.grabY
  d.moved = true
  d.preview = arrange(d, d.left, d.top)
}
function stop(e, keep) {
  const d = drag.value
  if (!d || (e && e.pointerId !== d.pointer)) return
  drag.value = null
  window.removeEventListener('keydown', escape)
  if (keep && d.moved) save(d.preview)
}
function escape(e) {
  if (e.key !== 'Escape') return
  stop(null, false)
  stopSizing(null, false)
}

// Resizing: drag the right edge; the width snaps to whole columns.
function startSizing(e, id) {
  if (e.button !== 0 || drag.value || sizing.value || cols.value === 1) return
  const p = placed.value.find((q) => q.id === id)
  e.currentTarget.setPointerCapture(e.pointerId)
  sizing.value = { id, pointer: e.pointerId, startX: e.clientX, startW: p.w, col: p.col, preview: null, changed: false }
  window.addEventListener('keydown', escape)
}
function moveSizing(e) {
  const d = sizing.value
  if (!d || e.pointerId !== d.pointer) return
  const w = clampWidth(d.startW + (e.clientX - d.startX) / colW.value, d.col, cols.value)
  d.changed = w !== d.startW
  d.preview = d.changed ? order.value.map((c) => (c.id === d.id ? { ...c, x: d.col, w } : c)) : null
}
function stopSizing(e, keep) {
  const d = sizing.value
  if (!d || (e && e.pointerId !== d.pointer)) return
  sizing.value = null
  window.removeEventListener('keydown', escape)
  if (keep && d.changed) save(d.preview)
}

// Keyboard: up/down move a card earlier or later, left/right move it a column,
// and with Shift, left/right make it narrower or wider.
function key(e, id) {
  // A list that re-sorts itself moves the grip in the page, which loses focus: put it back.
  const refocus = () => nextTick(() => [...root.value.querySelectorAll('.grip')].find((g) => g.dataset.id === id)?.focus())
  const list = readingOrder(placed.value).map((p) => ({ ...order.value.find((c) => c.id === p.id), x: p.col, w: p.w }))
  const i = list.findIndex((c) => c.id === id)
  const card = list[i]
  if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    if (cols.value === 1) return
    e.preventDefault()
    const w = clampWidth(card.w + (e.key === 'ArrowLeft' ? -1 : 1), card.x, cols.value)
    if (w !== card.w) {
      list[i] = { ...card, w }
      save(list)
      refocus()
    }
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const j = i + (e.key === 'ArrowUp' ? -1 : 1)
    if (j < 0 || j >= list.length) return
    e.preventDefault()
    list.splice(i, 1)
    list.splice(j, 0, card)
    save(list)
    refocus()
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && cols.value > 1) {
    e.preventDefault()
    const x = Math.max(0, Math.min(card.x + (e.key === 'ArrowLeft' ? -1 : 1), cols.value - Math.min(card.w, cols.value)))
    list[i] = { ...card, x }
    save(list)
    refocus()
  }
}

// Measure the grid's width and each card's height as they change.
const els = new Map()
let resize
function track(id, el) {
  if (el === els.get(id)) return
  if (els.get(id)) resize?.unobserve(els.get(id))
  if (el) {
    el.dataset.card = id
    els.set(id, el)
    resize?.observe(el)
  } else els.delete(id)
}
onMounted(() => {
  width.value = root.value.clientWidth
  // Applied on the next frame: changing the layout inside the observer's own
  // callback would trigger it again ("ResizeObserver loop" warnings).
  resize = new ResizeObserver((entries) => {
    const targets = entries.map((entry) => entry.target)
    requestAnimationFrame(() => {
      for (const el of targets) {
        if (el === root.value) {
          if (el.clientWidth !== width.value) width.value = el.clientWidth
        } else if (el.dataset.card && el.isConnected && heights[el.dataset.card] !== el.offsetHeight) {
          heights[el.dataset.card] = el.offsetHeight
        }
      }
      if (!ready.value) requestAnimationFrame(() => (ready.value = true))
    })
  })
  resize.observe(root.value)
  els.forEach((el) => resize.observe(el))
})
onUnmounted(() => {
  resize?.disconnect()
  window.removeEventListener('keydown', escape)
})
</script>

<template>
  <div ref="root" class="dash" :class="{ ready, dragging: drag || sizing }" :style="{ height: `${height}px` }">
    <div v-if="placeholder" class="dash-ph" :style="placeholder" aria-hidden="true"></div>
    <div
      v-for="c in cards" :key="c.id" :ref="(el) => track(c.id, el)"
      class="dash-card" :class="{ lifted: drag?.id === c.id, sizing: sizing?.id === c.id }" :style="styleFor(c.id)"
    >
      <button
        v-if="!c.fixed" type="button" class="grip" :data-id="c.id" :aria-label="cols > 1 ? `Move ${labelOf(c.id)}. Arrow keys move it; Shift and left or right arrow change its width.` : `Move ${labelOf(c.id)}. Up and down arrow keys move it.`" title="Drag to move"
        @pointerdown="start($event, c.id)" @pointermove="move" @pointerup="stop($event, true)" @pointercancel="stop($event, false)"
        @keydown="key($event, c.id)"
      >
        <AppIcon name="grip" />
      </button>
      <slot :name="c.id"><slot name="card" :id="c.id"></slot></slot>
      <button
        v-if="cols > 1" type="button" class="sizer" tabindex="-1" aria-hidden="true"
        title="Drag to make wider or narrower (or Shift + arrow keys on the grip)"
        @pointerdown="startSizing($event, c.id)" @pointermove="moveSizing" @pointerup="stopSizing($event, true)" @pointercancel="stopSizing($event, false)"
      ></button>
    </div>
  </div>
</template>
