<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { appendToLine, evaluate, highlight, money, refKey, sampleSheet, searchRefs, snapOutOfRef } from '../lib/calculator.js'
import { readCard } from '../lib/calcCard.js'
import AppIcon from './AppIcon.vue'

// A calculator that pulls up from the bottom, a little like Soulver: one calculation
// per line, the result on the right. Type @ to add an account or payment (or click a
// balance or amount on the page while it is open). Shift-click a card with a number, or
// drag it here, to add it too. The sheet is saved in this browser.
const props = defineProps({
  refs: { type: Object, required: true }, // from createRefs()
  storageKey: { type: String, required: true },
})
const open = defineModel('open', { type: Boolean, default: false })
const emit = defineEmits(['toast'])
defineOptions({ inheritAttrs: false }) // attributes go on the drawer, not the picker

const load = (key) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const save = (key, value) => {
  try {
    localStorage.setItem(key, value)
  } catch {}
}
const UI_KEY = 'lebank-calc-ui'
const text = ref(load(props.storageKey) ?? sampleSheet(props.refs))

// Numbers added from cards that are not a payment or an account ("Groceries, November
// 2026"): kept with the sheet, so its lines still add up next time.
const VALUES_KEY = `${props.storageKey}-values`
const values = ref((() => {
  try {
    return JSON.parse(load(VALUES_KEY)) ?? {}
  } catch {
    return {}
  }
})())
watch(values, (v) => save(VALUES_KEY, JSON.stringify(v)), { deep: true })
const valueRef = (label, v) => ({ kind: v.kind, label, value: v.value, sub: 'From a card on the page' })
const refs = computed(() => {
  const extra = Object.entries(values.value).map(([label, v]) => valueRef(label, v))
  const byKey = new Map(extra.map((r) => [r.label.toLowerCase(), r]))
  return {
    ...props.refs,
    list: [...props.refs.list, ...extra],
    find: (name) => props.refs.find(name) ?? byKey.get(name.trim().toLowerCase()) ?? null,
  }
})
const height = ref(Number(load(UI_KEY)) || Math.round(innerHeight * 0.5))
watch(text, (v) => save(props.storageKey, v))

const input = ref(null)
const drawer = ref(null)
const result = computed(() => evaluate(text.value, refs.value.find))
// One block per line, so a long line can wrap (like Soulver) and its result row can
// take the same height.
const mirror = computed(() => highlight(text.value, result.value.vars, refs.value.find).split('\n').slice(0, -1))
const mirrorEl = ref(null)
const lineHeights = ref([])
function measure() {
  const el = mirrorEl.value
  if (!el) return
  const hs = [...el.children].map((c) => c.offsetHeight)
  if (hs.join() !== lineHeights.value.join()) lineHeights.value = hs
}
let sizeWatch = null
watch(mirror, () => nextTick(measure))
const last = computed(() => [...result.value.results].reverse().find((r) => r && r.v !== undefined))

// The text box grows with its lines; the sheet around it scrolls.
async function fit() {
  await nextTick()
  const el = input.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
watch(text, fit)

// ---------- open, fold, resize ----------
function setSpace() {
  // Lets the page keep its last rows and the toast above the drawer.
  document.documentElement.style.setProperty('--calc-space', `${open.value ? height.value : 0}px`)
  document.body.classList.toggle('calc-open', open.value)
}
watch(open, async (on) => {
  setSpace()
  if (on) {
    await fit()
    input.value?.focus({ preventScroll: true })
  } else closePicker(false)
})
const toggle = () => (open.value = !open.value)
// On small screens the help sits behind a "?" button instead of under the sheet.
const helpOpen = ref(false)

let drag = null
function grabDown(e) {
  if (e.target.closest('button')) return
  drag = { y: e.clientY, h: drawer.value.offsetHeight, moved: false }
  e.currentTarget.setPointerCapture(e.pointerId)
}
const dragging = ref(false)
function grabMove(e) {
  if (!drag) return
  const dy = drag.y - e.clientY
  if (!drag.moved && Math.abs(dy) < 4) return
  if (!drag.moved) {
    drag.moved = true
    dragging.value = true
  }
  height.value = Math.round(Math.max(140, Math.min(innerHeight - 56, drag.h + dy)))
  setSpace()
}
function grabUp() {
  if (!drag) return
  dragging.value = false
  if (drag.moved) save(UI_KEY, String(height.value))
  else toggle()
  drag = null
}

// ---------- results ----------
async function copy(v) {
  const t = money(v).replace('−', '-')
  try {
    await navigator.clipboard.writeText(t)
    emit('toast', `Copied ${t}`)
  } catch {
    emit('toast', t)
  }
}
const shortError = (e) => (e.length > 28 ? 'Can’t read this' : e)

// ---------- adding accounts and payments ----------
function insertAt(label, from, to) {
  const v = text.value
  const before = v.slice(0, from)
  const pad = before && !/[\s(]$/.test(before) ? ' ' : ''
  const token = `${pad}@[${label}]`
  text.value = before + token + v.slice(to)
  placeCaret(from + token.length)
}
async function placeCaret(at) {
  await nextTick()
  input.value.focus({ preventScroll: true })
  input.value.setSelectionRange(at, at)
  lastCaret = at
}

const picker = ref(null)
const pickInput = ref(null)
const pickerOpen = ref(false)
const query = ref('')
const active = ref(0)
const pickerPos = ref({})
let atStart = null // where the @ is, while picking by typing
const options = computed(() => searchRefs(refs.value, query.value))
watch(options, () => (active.value = Math.min(active.value, Math.max(0, options.value.length - 1))))
const groupOf = (r) => (r.kind === 'acct' ? 'Accounts' : r.sub === 'From a card on the page' ? 'From the page' : 'Payments')
const dotOf = (r) => `var(--calc-${r.kind})`

function caretPoint() {
  const el = input.value
  const upto = el.value.slice(0, atStart ?? el.selectionStart)
  const lines = upto.split('\n')
  const cs = getComputedStyle(el)
  const ctx = document.createElement('canvas').getContext('2d')
  ctx.font = `${cs.fontSize} ${cs.fontFamily}`
  const r = el.getBoundingClientRect()
  return {
    x: r.left + parseFloat(cs.paddingLeft) + ctx.measureText(lines.at(-1)).width - el.scrollLeft,
    y: r.top + parseFloat(cs.paddingTop) + lines.length * parseFloat(cs.lineHeight),
    line: parseFloat(cs.lineHeight),
  }
}
async function openPicker(fromTyping) {
  const { x, y, line } = caretPoint()
  pickerOpen.value = true
  active.value = 0
  if (!fromTyping) query.value = ''
  await nextTick()
  const w = picker.value.offsetWidth
  const h = picker.value.offsetHeight
  pickerPos.value = {
    left: `${Math.max(8, Math.min(x - 8, innerWidth - w - 8))}px`,
    top: `${y + h + 8 > innerHeight ? Math.max(8, y - h - line - 4) : y + 4}px`,
  }
  if (!fromTyping) pickInput.value?.focus()
}
function closePicker(refocus) {
  if (!pickerOpen.value) return
  pickerOpen.value = false
  atStart = null
  if (refocus) input.value?.focus()
}
function choose(i) {
  const r = options.value[i]
  if (!r) return
  const el = input.value
  const from = atStart ?? el.selectionStart
  const to = atStart !== null ? Math.max(el.selectionStart, from + 1 + query.value.length) : el.selectionEnd
  closePicker(false)
  insertAt(r.label, from, to)
}
// While you type after @, what you type filters the list.
function checkAt() {
  const el = input.value
  const before = el.value.slice(0, el.selectionStart)
  const m = before.match(/@([^\s@[\]]*)$/)
  if (m && !before.endsWith('@[')) {
    atStart = el.selectionStart - m[0].length
    query.value = m[1]
    if (!pickerOpen.value) openPicker(true)
  } else if (pickerOpen.value && document.activeElement === el) closePicker(false)
}
function onInput(e) {
  text.value = e.target.value
  checkAt()
}
// References (@[…]) act as one piece: Backspace and Delete remove all of one, the arrows
// step over it, and a click inside puts the caret at its nearer edge.
function refKeys(e) {
  if (e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return
  const el = input.value
  const act = refKey(el.value, e.key, el.selectionStart, el.selectionEnd)
  if (!act) return
  e.preventDefault()
  if ('caret' in act) return el.setSelectionRange(act.caret, act.caret)
  el.setSelectionRange(act.from, act.to)
  // execCommand keeps the browser's undo; setting the text is the fallback (it can
  // report success without deleting, e.g. when the page doesn't have focus).
  const before = el.value
  document.execCommand('delete')
  if (el.value === before) {
    text.value = el.value.slice(0, act.from) + el.value.slice(act.to)
    placeCaret(act.from)
  }
}
function snapCaret() {
  const el = input.value
  if (!el || el.selectionStart !== el.selectionEnd) return
  const at = snapOutOfRef(el.value, el.selectionStart)
  if (at !== el.selectionStart) el.setSelectionRange(at, at)
}
function onKeydown(e) {
  if (pickerOpen.value) return pickKeys(e)
  refKeys(e)
}
function pickKeys(e) {
  if (!pickerOpen.value) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    active.value = Math.max(0, Math.min(options.value.length - 1, active.value + (e.key === 'ArrowDown' ? 1 : -1)))
    nextTick(() => picker.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }))
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault()
    choose(active.value)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closePicker(true)
  }
}
function addButton() {
  atStart = null
  openPicker(false)
}
function clear() {
  text.value = ''
  input.value?.focus()
}

// ---------- the page behind: click balances and amounts ----------
let lastCaret = null
const rememberCaret = () => (lastCaret = input.value?.selectionStart ?? null)
// The name a card goes into the sum under (null if it can't be added).
function labelFor(el) {
  const card = readCard(el) ?? (el.dataset.calcPay ? { pay: el.dataset.calcPay } : el.dataset.calcAcct ? { acct: el.dataset.calcAcct } : null)
  if (!card) return null
  if (card.pay) return props.refs.labelForPayment(card.pay) ?? null
  if (card.acct) return props.refs.labelForAccount(card.acct) ?? null
  // A payment or account already called this keeps the name; this number gets " #2".
  let label = card.label
  for (let n = 2; props.refs.find(label); n++) label = `${card.label} #${n}`
  values.value[label] = { value: card.value, kind: card.kind }
  return label
}
async function add(el) {
  const label = labelFor(el)
  if (!label) return
  const wasOpen = open.value
  if (!wasOpen) {
    open.value = true
    await nextTick()
  }
  const caret = wasOpen && document.activeElement === input.value ? input.value.selectionStart : lastCaret
  const next = appendToLine(text.value, caret, label)
  text.value = next.text
  placeCaret(next.caret)
  emit('toast', `Added ${label}`)
}
// Shift-click a card (anywhere), or click a balance or amount while the calculator is open.
const cardAt = (e) => (e.shiftKey ? e.target.closest?.('[data-calc-card]:not([data-calc-noshift])') : null)
function onPageClick(e) {
  const el = cardAt(e) || (open.value && !e.shiftKey ? e.target.closest?.('[data-calc-pay], [data-calc-acct]') : null)
  if (!el || drawer.value.contains(el)) return
  e.preventDefault()
  e.stopPropagation() // don't also open the payment's details
  add(el)
}
// Shift would otherwise select text from the last click to this one.
function onMouseDown(e) {
  if (cardAt(e)) e.preventDefault()
}

// Drag a card onto the calculator. While you drag, a folded calculator peeks up.
let dragged = null
const dropping = ref(false)
const dragActive = ref(false)
function onDragStart(e) {
  const el = e.target.closest?.('[data-calc-card]')
  if (!el || drawer.value.contains(el)) return
  dragged = el
  e.dataTransfer.setData('application/x-cashew-calc', '1')
  dragActive.value = true
  document.body.classList.add('calc-drag')
}
function onDragEnd() {
  dragged = null
  dragActive.value = false
  dropping.value = false
  document.body.classList.remove('calc-drag')
}
function onDragOver(e) {
  if (!dragged) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'copy'
  dropping.value = true
}
function onDragLeave(e) {
  if (!drawer.value.contains(e.relatedTarget)) dropping.value = false
}
function onDrop(e) {
  if (!dragged) return
  e.preventDefault() // not into the text as plain text
  const el = dragged
  onDragEnd()
  add(el)
}
// Escape on the ? closes the help first (and nothing else).
function closeHelp(e) {
  if (!helpOpen.value) return
  e.stopPropagation()
  helpOpen.value = false
}
function onPointer(e) {
  if (helpOpen.value && !e.target.closest?.('.calc-foot, .calc-help')) helpOpen.value = false
  if (pickerOpen.value && !picker.value?.contains(e.target) && e.target !== input.value) closePicker(false)
}

const mac = /Mac|iPhone|iPad/.test(navigator.platform)
const shortcut = mac ? '⌘J' : 'Ctrl+J'
function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j') {
    e.preventDefault()
    toggle()
  }
}
onMounted(() => {
  document.addEventListener('click', onPageClick, true)
  document.addEventListener('mousedown', onMouseDown, true)
  document.addEventListener('dragstart', onDragStart)
  document.addEventListener('dragend', onDragEnd)
  document.addEventListener('pointerdown', onPointer, true)
  document.addEventListener('keydown', onKey)
  setSpace()
  fit()
  sizeWatch = new ResizeObserver(() => {
    measure()
    fit()
  })
  sizeWatch.observe(mirrorEl.value)
  measure()
})
onUnmounted(() => {
  sizeWatch?.disconnect()
  document.removeEventListener('click', onPageClick, true)
  document.removeEventListener('mousedown', onMouseDown, true)
  document.removeEventListener('dragstart', onDragStart)
  document.removeEventListener('dragend', onDragEnd)
  document.body.classList.remove('calc-drag')
  document.removeEventListener('pointerdown', onPointer, true)
  document.removeEventListener('keydown', onKey)
  document.documentElement.style.removeProperty('--calc-space')
  document.body.classList.remove('calc-open')
})
defineExpose({ toggle, shortcut })
</script>

<template>
  <section
    v-bind="$attrs" id="calc" ref="drawer" class="calc" :class="{ folded: !open, dragging, dropping, 'show-help': helpOpen }" :style="{ '--calc-h': `${height}px` }"
    aria-label="Calculator" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop"
  >
    <div class="calc-grab" title="Drag to resize. Click to hide." @pointerdown="grabDown" @pointermove="grabMove" @pointerup="grabUp" @pointercancel="grabUp">
      <span class="calc-handle" aria-hidden="true"></span>
      <h2>Calculator</h2>
      <span class="calc-peek" aria-live="polite"><template v-if="dragActive">Drop here to add it</template><template v-else-if="last">Last result <b>{{ money(last.v) }} kr</b></template></span>
      <div class="calc-tools">
        <button type="button" title="Add an account or a payment (or type @)" @click="addButton">+ Account or payment</button>
        <button type="button" class="calc-wide" @click="clear">Clear</button>
        <button type="button" class="calc-icon calc-help" :aria-expanded="helpOpen" aria-controls="calc-help" aria-label="How to use the calculator" title="How to use it" @click="helpOpen = !helpOpen" @keydown.esc="closeHelp">?</button>
        <button type="button" class="calc-icon" :aria-expanded="open" aria-controls="calc" :aria-label="'Hide the calculator'" :title="`Hide (${shortcut})`" @click="toggle">
          <AppIcon name="chevronDown" />
        </button>
      </div>
    </div>
    <div class="calc-body" :inert="!open">
      <div class="calc-sheet">
        <div class="calc-editor">
          <div ref="mirrorEl" class="calc-mirror" aria-hidden="true">
            <!-- eslint-disable-next-line vue/no-v-html -- built by highlight(), which escapes all text -->
            <div v-for="(line, i) in mirror" :key="i" class="calc-ln" v-html="line || '&#8203;'"></div>
          </div>
          <textarea
            ref="input" :value="text" spellcheck="false" autocomplete="off" aria-label="Calculations, one per line"
            @input="onInput" @keydown="onKeydown" @blur="rememberCaret" @mouseup="snapCaret" @focus="snapCaret"
          ></textarea>
        </div>
        <div class="calc-results" aria-label="Results">
          <div v-for="(r, i) in result.results" :key="i" class="calc-res" :style="lineHeights[i] ? { height: `${lineHeights[i]}px` } : null">
            <template v-if="r">
              <span v-if="r.how && !r.error" class="calc-how" :title="`${r.how} =`">{{ r.how }} =</span>
              <span v-if="r.error" class="err" :title="r.error">{{ shortError(r.error) }}</span>
              <span v-else-if="r.pct !== undefined" class="pct">{{ money(r.pct) }}%</span>
              <button v-else type="button" :class="{ neg: r.v < 0, sum: r.sum }" :title="`Copy ${money(r.v)}`" @click="copy(r.v)">{{ money(r.v) }}</button>
            </template>
          </div>
        </div>
      </div>
      <div id="calc-help" class="calc-foot" role="note">
        <span><code>@</code> account or payment</span>
        <span><code>sum</code> lines above, to the last empty line</span>
        <span><code>prev</code> line above</span>
        <span>Grey: the line with its numbers filled in</span>
        <span><code>rent = 9200</code> name a number</span>
        <span><code>20% of</code>, <code>+ 10%</code> and <code>15% off</code></span>
        <span>Text and <code>Label:</code> are ignored</span>
        <span>Click a result to copy it</span>
        <span>Shift-click or drag a card with a number to add it</span>
      </div>
    </div>
  </section>
  <button type="button" class="calctoggle" aria-controls="calc" :aria-expanded="open" :title="`Calculator (${shortcut})`" :inert="$attrs.inert" @click="toggle">
    <AppIcon name="calc" /><span>Calculator</span><kbd>{{ shortcut }}</kbd>
  </button>
  <Teleport to="body">
    <div v-if="pickerOpen" ref="picker" class="calc-picker" :style="pickerPos">
      <input ref="pickInput" v-model="query" placeholder="Search accounts and payments" aria-label="Search accounts and payments" autocomplete="off" @input="active = 0" @keydown="pickKeys">
      <ul role="listbox" aria-label="Accounts and payments" @pointerdown="$event.pointerType === 'mouse' && $event.preventDefault()">
        <li v-if="!options.length" class="none">Nothing with that name.</li>
        <template v-for="(r, i) in options" :key="r.label">
          <li v-if="i === 0 || groupOf(options[i - 1]) !== groupOf(r)" class="grp" role="presentation">{{ groupOf(r) }}</li>
          <li class="opt" role="option" :aria-selected="i === active" @pointermove="$event.pointerType === 'mouse' && (active = i)" @click="choose(i)">
            <i :style="{ background: dotOf(r) }"></i>
            <span>{{ r.label }}<small>{{ r.sub }}</small></span>
            <b :class="{ in: r.kind === 'in' }">{{ money(r.value) }}</b>
          </li>
        </template>
      </ul>
    </div>
  </Teleport>
</template>
