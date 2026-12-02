<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { appendToLine, evaluate, highlight, money, refKey, sampleSheet, searchRefs, snapOutOfRef } from '../lib/calculator.js'
import AppIcon from './AppIcon.vue'

// A calculator that pulls up from the bottom, a little like Soulver: one calculation
// per line, the result on the right. Type @ to add an account or payment (or click a
// balance or amount on the page while it is open). The sheet is saved in this browser.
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
const height = ref(Number(load(UI_KEY)) || Math.round(innerHeight * 0.5))
watch(text, (v) => save(props.storageKey, v))

const input = ref(null)
const drawer = ref(null)
const result = computed(() => evaluate(text.value, props.refs.find))
const mirror = computed(() => highlight(text.value, result.value.vars, props.refs.find))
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
const options = computed(() => searchRefs(props.refs, query.value))
watch(options, () => (active.value = Math.min(active.value, Math.max(0, options.value.length - 1))))
const groupOf = (r) => (r.kind === 'acct' ? 'Accounts' : 'Payments')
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
function onPageClick(e) {
  if (!open.value) return
  const el = e.target.closest?.('[data-calc-pay], [data-calc-acct]')
  if (!el || drawer.value.contains(el)) return
  const label = el.dataset.calcPay ? props.refs.labelForPayment(el.dataset.calcPay) : props.refs.labelForAccount(el.dataset.calcAcct)
  if (!label) return
  e.preventDefault()
  e.stopPropagation() // don't also open the payment's details
  const next = appendToLine(text.value, document.activeElement === input.value ? input.value.selectionStart : lastCaret, label)
  text.value = next.text
  placeCaret(next.caret)
  emit('toast', `Added ${label}`)
}
function onPointer(e) {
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
  document.addEventListener('pointerdown', onPointer, true)
  document.addEventListener('keydown', onKey)
  setSpace()
  fit()
})
onUnmounted(() => {
  document.removeEventListener('click', onPageClick, true)
  document.removeEventListener('pointerdown', onPointer, true)
  document.removeEventListener('keydown', onKey)
  document.documentElement.style.removeProperty('--calc-space')
  document.body.classList.remove('calc-open')
})
defineExpose({ toggle, shortcut })
</script>

<template>
  <section
    v-bind="$attrs" id="calc" ref="drawer" class="calc" :class="{ folded: !open, dragging }" :style="{ '--calc-h': `${height}px` }"
    aria-label="Calculator"
  >
    <div class="calc-grab" title="Drag to resize. Click to hide." @pointerdown="grabDown" @pointermove="grabMove" @pointerup="grabUp" @pointercancel="grabUp">
      <span class="calc-handle" aria-hidden="true"></span>
      <h2>Calculator</h2>
      <span class="calc-peek" aria-live="polite"><template v-if="last">Last result <b>{{ money(last.v) }} kr</b></template></span>
      <div class="calc-tools">
        <button type="button" title="Add an account or a payment (or type @)" @click="addButton">+ Account or payment</button>
        <button type="button" class="calc-wide" @click="clear">Clear</button>
        <button type="button" class="calc-icon" :aria-expanded="open" aria-controls="calc" :aria-label="'Hide the calculator'" :title="`Hide (${shortcut})`" @click="toggle">
          <AppIcon name="chevronDown" />
        </button>
      </div>
    </div>
    <div class="calc-body" :inert="!open">
      <div class="calc-sheet">
        <div class="calc-editor">
          <!-- eslint-disable-next-line vue/no-v-html -- built by highlight(), which escapes all text -->
          <div class="calc-mirror" aria-hidden="true" v-html="mirror"></div>
          <textarea
            ref="input" :value="text" spellcheck="false" autocomplete="off" wrap="off" aria-label="Calculations, one per line"
            @input="onInput" @keydown="onKeydown" @blur="rememberCaret" @mouseup="snapCaret" @focus="snapCaret"
            @scroll="$event.target.previousElementSibling.scrollLeft = $event.target.scrollLeft"
          ></textarea>
        </div>
        <div class="calc-results" aria-label="Results">
          <div v-for="(r, i) in result.results" :key="i" class="calc-res">
            <template v-if="r">
              <span v-if="r.error" class="err" :title="r.error">{{ shortError(r.error) }}</span>
              <span v-else-if="r.pct !== undefined" class="pct">{{ money(r.pct) }}%</span>
              <button v-else type="button" :class="{ neg: r.v < 0, sum: r.sum }" :title="`Copy ${money(r.v)}`" @click="copy(r.v)">{{ money(r.v) }}</button>
            </template>
          </div>
        </div>
      </div>
      <div class="calc-foot">
        <span><code>@</code> account or payment</span>
        <span><code>sum</code> lines above, to the last empty line</span>
        <span><code>prev</code> line above</span>
        <span><code>rent = 9200</code> name a number</span>
        <span><code>20% of</code> · <code>+ 10%</code> · <code>15% off</code></span>
        <span>Text and <code>Label:</code> are ignored · click a result to copy it · click a balance or amount on the page to add it</span>
      </div>
    </div>
  </section>
  <Teleport to="body">
    <div v-if="pickerOpen" ref="picker" class="calc-picker" :style="pickerPos">
      <input ref="pickInput" v-model="query" placeholder="Search accounts and payments" aria-label="Search accounts and payments" autocomplete="off" @input="active = 0" @keydown="pickKeys">
      <ul role="listbox" aria-label="Accounts and payments" @pointerdown.prevent>
        <li v-if="!options.length" class="none">Nothing with that name.</li>
        <template v-for="(r, i) in options" :key="r.label">
          <li v-if="i === 0 || groupOf(options[i - 1]) !== groupOf(r)" class="grp" role="presentation">{{ groupOf(r) }}</li>
          <li class="opt" role="option" :aria-selected="i === active" @pointermove="active = i" @click="choose(i)">
            <i :style="{ background: dotOf(r) }"></i>
            <span>{{ r.label }}<small>{{ r.sub }}</small></span>
            <b :class="{ in: r.kind === 'in' }">{{ money(r.value) }}</b>
          </li>
        </template>
      </ul>
    </div>
  </Teleport>
</template>
