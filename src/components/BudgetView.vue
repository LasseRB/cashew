<script setup>
// The Budget tab: your year as one table, like a spreadsheet. Months up to today are your
// real payments; months to come are your plan. Sums in src/lib/budget.js.
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { colorVar } from '../lib/colors.js'
import { CALCS, EVERY, MONTH_NAMES, calcValue, isIncome, planFromHistory, roundTo, tableRows } from '../lib/budget.js'
import { parseKroner } from '../lib/bills.js'
import { toCsv, toXlsx } from '../lib/sheet.js'

const props = defineProps({
  table: { type: Object, required: true },
  budget: { type: Object, required: true }, // your saved budget choices
  year: { type: Number, required: true },
  years: { type: Array, required: true },
  account: { type: Object, required: true },
  categories: { type: Array, required: true },
  showFor: { type: Object, required: true },
  categoryColor: { type: Function, required: true },
})
const emit = defineEmits(['set', 'year', 'message'])
const set = (key, value) => emit('set', key, value)

const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const t = computed(() => props.table)
const all = computed(() => props.account.id === 'all')
const calcs = computed(() => (Array.isArray(props.budget.calc) && props.budget.calc.length === 2 ? props.budget.calc : ['usual', 'year']))
const span = computed(() => 14 + calcs.value.length)

// Whole kroner, Danish style; nothing shows as a dash.
const num = (v) => (Math.round(v) ? Math.abs(Math.round(v)).toLocaleString('da-DK') : '–')
const numSigned = (v) => (Math.round(v) < 0 ? `−${num(v)}` : num(v))
const calcText = (row, kind) => {
  const v = calcValue(kind, row, t.value.states)
  return v == null ? '–' : num(v)
}
// What you typed: a number, or null for an empty box. NaN for anything else.
function read(text) {
  const s = String(text ?? '').trim()
  if (!s) return null
  const k = /^(\d+(?:[.,]\d+)?)\s*k$/i.exec(s)
  if (k) return Math.round(Number(k[1].replace(',', '.')) * 1000)
  return parseKroner(s)
}
const tint = (key) => ({ '--tint': colorVar(props.categoryColor(key)) ?? 'var(--border)' })

// Folded headlines (and the totals at the bottom), and categories with their extra rows hidden.
const folded = reactive(new Set())
const closedSubs = reactive(new Set())
const fold = (id) => (folded.has(id) ? folded.delete(id) : folded.add(id))
const toggleSubs = (key) => (closedSubs.has(key) ? closedSubs.delete(key) : closedSubs.add(key))

// ---------- Your plan ----------
const planKey = computed(() => `plan:${props.year}`)
const plan = computed(() => props.budget[planKey.value] ?? {})
// How this year's budget started: 'history' (your last 12 months) or 'empty'. You can
// switch later to try the other: that replaces the plan and the months you typed, with Undo.
const startKey = computed(() => `start:${props.year}`)
const started = computed(() => props.budget[startKey.value] ?? (Object.keys(plan.value).length ? 'history' : 'empty'))
function makePlan(fromHistory) {
  const keys = [planKey.value, `months:${props.year}`, startKey.value]
  const before = keys.map((k) => props.budget[k] ?? null)
  const switching = t.value.hasPlan
  set(planKey.value, fromHistory ? planFromHistory(t.value) : {})
  set(`months:${props.year}`, null)
  set(startKey.value, fromHistory ? 'history' : 'empty')
  const undo = { label: 'Undo', run: () => keys.forEach((k, i) => set(k, before[i])) }
  emit('message', fromHistory
    ? `Your ${props.year} budget ${switching ? 'now ' : ''}starts from your last 12 months. Change any number.`
    : `${switching ? 'Your' : 'An empty'} budget for ${props.year}${switching ? ' is empty again' : ''}. Type what you plan a month.`, switching ? [undo] : [])
}
// On one account, amounts are that account's part: saved as the amount for all accounts.
const toAll = (row, v) => (all.value || !row.share ? v : v / row.share)
function setPlan(row, event) {
  const v = read(event.target.value)
  if (Number.isNaN(v)) return (event.target.value = row.plan ? num(row.plan) : '')
  const next = { ...plan.value }
  if (v === null) delete next[row.key]
  else next[row.key] = toAll(row, v)
  set(planKey.value, next)
}
function useUsual(row) {
  set(planKey.value, { ...plan.value, [row.key]: roundTo(row.usualBase) })
}
const showUsual = (row) => all.value && row.usualBase != null && Math.abs(roundTo(row.usualBase) - (row.plan ?? 0)) > 50
function setMonth(row, m, event) {
  const v = read(event.target.value)
  if (Number.isNaN(v)) return (event.target.value = num(row.values[m - 1]))
  const key = `months:${props.year}`
  const mine = { ...(props.budget[key] ?? {}) }
  const months = { ...(mine[row.key] ?? {}) }
  if (v === null) delete months[m]
  else months[m] = toAll(row, v)
  if (Object.keys(months).length) mine[row.key] = months
  else delete mine[row.key]
  set(key, Object.keys(mine).length ? mine : null)
}
// Headlines with no categories: typed in like a spreadsheet.
function setOwn(h, m, event) {
  const v = read(event.target.value)
  if (Number.isNaN(v)) return (event.target.value = '')
  const key = `own:${props.year}`
  const own = { ...(props.budget[key] ?? {}) }
  const row = { plan: own[h.id]?.plan ?? null, months: { ...(own[h.id]?.months ?? {}) } }
  if (m === 'plan') row.plan = v
  else if (v === null || v === row.plan) delete row.months[m]
  else row.months[m] = v
  own[h.id] = row
  set(key, own)
}
const extras = (row) => [
  ...row.repeats.filter((r) => r.state === 'yes').map((r) => `+ ${num(r.amount)} ${r.every === 12 ? `in ${MONTH_NAMES[(r.months[0] ?? 1) - 1]}` : EVERY[r.every]}`),
  ...row.items.map((it) => `+ ${num(it.amount)} in ${MONTH_NAMES[it.month - 1]}`),
]

// ---------- Payments every quarter or year ----------
const repeats = computed(() => props.budget.repeats ?? {})
function setRepeat(r, change) {
  set('repeats', { ...repeats.value, [r.key]: { ...repeats.value[r.key], ...change } })
}
function repeatAmount(r, event) {
  const v = read(event.target.value)
  if (!v || Number.isNaN(v)) return (event.target.value = num(r.amount))
  setRepeat(r, { amount: v })
}
function dropRepeat(r) {
  setRepeat(r, { state: 'no' })
  emit('message', r.state === 'yes' ? `"${r.name}" is out of your plan` : `We won't suggest "${r.name}" again`)
}

// ---------- Payments you expect ----------
const adding = ref(false)
const form = reactive({ name: '', category: '', amount: '', month: '' })
const futureMonths = computed(() => t.value.states.map((s, i) => (s === 'future' ? i + 1 : null)).filter(Boolean))
function openAdd() {
  Object.assign(form, { name: '', category: props.categories.find((c) => props.showFor[c] !== 'in') ?? '', amount: '', month: futureMonths.value[0] ?? 12 })
  adding.value = true
  nextTick(() => document.getElementById('bt-add-name')?.focus())
}
function addItem() {
  const amount = read(form.amount)
  if (!form.name.trim() || !amount || Number.isNaN(amount)) return emit('message', 'Please give it a name and an amount.')
  const sign = isIncome(form.category, props.showFor, 1) ? 1 : -1
  const id = `e${Date.now().toString(36)}`
  set('items', { ...(props.budget.items ?? {}), [id]: { name: form.name.trim().slice(0, 60), category: form.category, amount: sign * Math.abs(amount), year: props.year, month: +form.month, account: all.value ? null : props.account.id } })
  adding.value = false
}
function removeItem(it) {
  const items = { ...(props.budget.items ?? {}) }
  delete items[it.id]
  set('items', items)
}

// ---------- Headlines ----------
const groups = () => t.value.groups.map((g) => ({ ...g, cats: [...g.cats] }))
async function newHeadline() {
  const id = `h${Date.now().toString(36)}`
  set('groups', [...groups(), { id, title: 'New headline', cats: [] }])
  await nextTick()
  const el = document.querySelector(`[data-head="${id}"]`)
  if (!el) return
  el.focus()
  getSelection()?.selectAllChildren(el)
}
function renameHeadline(h, event) {
  const title = event.target.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!title || title === h.title) return (event.target.textContent = h.title)
  set('groups', groups().map((g) => (g.id === h.id ? { ...g, title } : g)))
}
function titleKey(h, event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    event.target.blur()
  }
  if (event.key === 'Escape') {
    event.target.textContent = h.title
    event.target.blur()
  }
}
function removeHeadline(h) {
  set('groups', groups().filter((g) => g.id !== h.id))
  const key = `own:${props.year}`
  if (props.budget[key]?.[h.id]) {
    const own = { ...props.budget[key] }
    delete own[h.id]
    set(key, own)
  }
}

// Dragging a category by its grip: onto another category (it goes before it) or a headline.
const dragging = ref(null)
const over = ref(null)
function dragStart(key, event) {
  dragging.value = key
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', key)
}
function dragOver(target, event) {
  if (!dragging.value) return
  event.preventDefault()
  over.value = target
}
function drop(target) {
  const key = dragging.value
  dragging.value = over.value = null
  if (!key || key === target.before) return
  const next = groups().map((g) => ({ ...g, cats: g.cats.filter((c) => c !== key) }))
  const into = next.find((g) => g.id === target.group)
  if (into) {
    const at = target.before ? into.cats.indexOf(target.before) : -1
    if (at < 0) into.cats.push(key)
    else into.cats.splice(at, 0, key)
  }
  // Onto "Not grouped": it just leaves its headline.
  set('groups', next)
}
const dragEnd = () => (dragging.value = over.value = null)

// ---------- Download ----------
const menuOpen = ref(false)
function download(kind) {
  menuOpen.value = false
  const name = `budget-${props.year}${all.value ? '' : `-${props.account.name.toLowerCase().replace(/[^a-z0-9æøå]+/g, '-')}`}`
  if (kind === 'pdf') return window.print()
  const rows = tableRows(t.value, calcs.value)
  const blob = kind === 'csv'
    ? new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })
    : new Blob([toXlsx(rows, { bold: [0, ...rows.map((r, i) => (r[0] && !String(r[0]).startsWith(' ') ? i : null)).filter((i) => i != null)] })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${name}.${kind}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
// On narrow screens, start with this month in view rather than January.
const wrap = ref(null)
async function showNow() {
  await nextTick()
  const el = wrap.value
  const now = el?.querySelector('th.now')
  const first = el?.querySelector('th')
  if (!now || !first || now.offsetLeft + now.offsetWidth <= el.clientWidth) return
  el.scrollLeft = now.offsetLeft - first.offsetWidth - now.offsetWidth * 2
}
watch(() => [props.year, t.value.hasPlan], showNow)
const closeMenu = (e) => {
  if (menuOpen.value && !e.target.closest?.('.bt-download')) menuOpen.value = false
}
const escMenu = (e) => e.key === 'Escape' && (menuOpen.value = false)
onMounted(() => {
  showNow()
  document.addEventListener('click', closeMenu)
  document.addEventListener('keydown', escMenu)
})
onUnmounted(() => {
  document.removeEventListener('click', closeMenu)
  document.removeEventListener('keydown', escMenu)
})

const cellClass = (i, extra = '') => [t.value.states[i], extra]
const blurOnEnter = (e) => e.key === 'Enter' && e.target.blur()
</script>

<template>
  <div class="budget-view">
    <div class="bt-title">
      <div>
        <small class="help">{{ all ? 'All accounts' : account.name }}</small>
        <h1>Budget for {{ year }}</h1>
      </div>
      <nav class="tabs" aria-label="Year">
        <button v-for="y in years" :key="y" type="button" :class="{ on: y === year }" :aria-pressed="y === year" @click="emit('year', y)">{{ y }}</button>
      </nav>
      <nav v-if="t.hasPlan" class="tabs bt-noprint" aria-label="Start from" title="Switch to try the other start. It replaces your plan; you can undo it.">
        <button v-if="t.hasHistory || started === 'history'" type="button" :class="{ on: started === 'history' }" :aria-pressed="started === 'history'" @click="started !== 'history' && makePlan(true)">From my last 12 months</button>
        <button type="button" :class="{ on: started === 'empty' }" :aria-pressed="started === 'empty'" @click="started !== 'empty' && makePlan(false)">Empty</button>
      </nav>
      <div v-if="t.hasPlan" class="bt-download bt-noprint">
        <button type="button" :aria-expanded="menuOpen" aria-haspopup="menu" @click="menuOpen = !menuOpen"><AppIcon name="download" /> Download as</button>
        <div v-if="menuOpen" class="bt-menu" role="menu">
          <button type="button" role="menuitem" @click="download('csv')">CSV<small>For any spreadsheet</small></button>
          <button type="button" role="menuitem" @click="download('xlsx')">Excel<small>An .xlsx file</small></button>
          <button type="button" role="menuitem" @click="download('pdf')">PDF<small>Print it, or save it as a PDF</small></button>
        </div>
      </div>
    </div>

    <section v-if="!t.hasPlan" class="panel bt-start">
      <h2>No budget for {{ year }} yet</h2>
      <p>A budget is your plan for each month. We can start it from what you usually spend, and you change what you like.</p>
      <div class="bt-start-actions">
        <button v-if="t.hasHistory" type="button" class="primary" @click="makePlan(true)">Make a budget from my last 12 months</button>
        <button type="button" @click="makePlan(false)">Start with an empty one</button>
      </div>
    </section>

    <div v-else class="frame bt-frame">
      <div ref="wrap" class="bt-wrap">
        <table class="bt">
          <thead>
            <tr>
              <th>Category</th>
              <th>Plan a month</th>
              <th v-for="(m, i) in MONTH_NAMES" :key="m" :class="t.states[i]" :title="t.states[i] === 'future' ? 'Your plan' : t.states[i] === 'now' ? 'This month so far' : null">{{ m }}</th>
              <th v-for="(k, j) in calcs" :key="j" class="bt-calc">
                <select :value="k" :aria-label="`Sum ${j + 1}`" :title="CALCS[k].help" @change="set('calc', calcs.map((c, n) => (n === j ? $event.target.value : c)))">
                  <option v-for="(c, id) in CALCS" :key="id" :value="id">{{ c.label }}</option>
                </select>
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-for="h in t.headlines" :key="h.id">
              <tr v-if="h.typed" class="bt-head typed" :class="{ over: over?.group === h.id && !over.before }" @dragover="dragOver({ group: h.id }, $event)" @drop="drop({ group: h.id })">
                <td>
                  <span class="bt-name">
                    <span class="bt-gap"></span>
                    <span class="bt-htitle" contenteditable="plaintext-only" spellcheck="false" :data-head="h.id" title="Click to rename" @keydown="titleKey(h, $event)" @blur="renameHeadline(h, $event)">{{ h.title }}</span>
                    <button type="button" class="bt-x" :aria-label="`Remove ${h.title}`" title="Remove this headline" @click="removeHeadline(h)">✕</button>
                  </span>
                  <small class="bt-hint">Type amounts, or drag categories here</small>
                </td>
                <td class="edit plan"><input :value="h.plan ? num(h.plan) : ''" placeholder="–" :aria-label="`Plan a month for ${h.title}`" title="Fills every month. Type in a month to change just that one." @change="setOwn(h, 'plan', $event)" @keydown="blurOnEnter"></td>
                <td v-for="(v, i) in h.values" :key="i" class="edit" :class="cellClass(i, h.typedMonths[i + 1] != null ? 'own' : '')">
                  <input :value="v ? num(v) : ''" placeholder="–" :aria-label="`${h.title} in ${LONG[i]}`" @change="setOwn(h, i + 1, $event)" @keydown="blurOnEnter">
                </td>
                <td v-for="(k, j) in calcs" :key="j" class="bt-calc">{{ calcText(h, k) }}</td>
              </tr>
              <template v-else>
                <tr class="bt-head" :class="{ over: over?.group === h.id && !over.before }" @dragover="dragOver({ group: h.id }, $event)" @drop="drop({ group: h.id })">
                  <td>
                    <span class="bt-name">
                      <button type="button" class="bt-fold" :class="{ shut: folded.has(h.id) }" :aria-expanded="!folded.has(h.id)" :title="`${folded.has(h.id) ? 'Show' : 'Hide'} the categories under ${h.title}`" @click="fold(h.id)">▾</button>
                      <span v-if="h.fixed" class="bt-htitle">{{ h.title }}</span>
                      <span v-else class="bt-htitle" contenteditable="plaintext-only" spellcheck="false" :data-head="h.id" title="Click to rename" @keydown="titleKey(h, $event)" @blur="renameHeadline(h, $event)">{{ h.title }}</span>
                      <small v-if="folded.has(h.id)">{{ h.rows.length }} {{ h.rows.length === 1 ? 'category' : 'categories' }}</small>
                    </span>
                  </td>
                  <td class="bt-num">{{ h.plan == null ? '' : num(h.plan) }}</td>
                  <td v-for="(v, i) in h.values" :key="i" :class="cellClass(i)">{{ num(v) }}</td>
                  <td v-for="(k, j) in calcs" :key="j" class="bt-calc">{{ calcText(h, k) }}</td>
                </tr>
                <template v-for="r in folded.has(h.id) ? [] : h.rows" :key="r.key">
                  <tr
                    class="bt-cat" :class="{ over: over?.before === r.key, dragging: dragging === r.key }" :style="tint(r.key)"
                    @dragover="dragOver({ group: h.id, before: r.key }, $event)" @drop="drop({ group: h.id, before: r.key })"
                  >
                    <td>
                      <span class="bt-name">
                        <span class="bt-grip" draggable="true" title="Drag to move" @dragstart="dragStart(r.key, $event)" @dragend="dragEnd"><AppIcon name="grip" /></span>
                        <i class="dot" :class="{ none: !categoryColor(r.key) }" :style="{ background: colorVar(categoryColor(r.key)) }"></i>
                        <span>{{ r.name }}</span>
                        <button
                          v-if="r.repeats.length + r.items.length" type="button" class="bt-subs" :aria-expanded="!closedSubs.has(r.key)"
                          :title="`${closedSubs.has(r.key) ? 'Show' : 'Hide'} the payments that don't come every month`" @click="toggleSubs(r.key)"
                        >{{ closedSubs.has(r.key) ? '▸' : '▾' }} {{ r.repeats.length + r.items.length }}</button>
                      </span>
                    </td>
                    <td class="plan">
                      <input :value="r.plan ? num(r.plan) : ''" placeholder="–" :aria-label="`Plan a month for ${r.name}`" @change="setPlan(r, $event)" @keydown="blurOnEnter">
                      <span v-for="e in extras(r)" :key="e" class="bt-extra">{{ e }}</span>
                      <button v-if="showUsual(r)" type="button" class="link" title="Your usual month, without the payments that come every quarter or year" @click="useUsual(r)">Use usual: {{ num(roundTo(r.usualBase)) }}</button>
                    </td>
                    <template v-for="(v, i) in r.values" :key="i">
                      <td v-if="t.states[i] === 'future'" class="edit" :class="cellClass(i, r.typed[i + 1] ? 'own' : '')">
                        <input :value="v ? num(v) : ''" placeholder="–" :aria-label="`${r.name} in ${LONG[i]}`" :title="r.typed[i + 1] ? 'You typed this. Empty it to use the plan again.' : `Type your own amount for ${LONG[i]}`" @change="setMonth(r, i + 1, $event)" @keydown="blurOnEnter">
                      </td>
                      <td v-else :class="cellClass(i)">{{ numSigned(v) }}</td>
                    </template>
                    <td v-for="(k, j) in calcs" :key="j" class="bt-calc">{{ calcText(r, k) }}</td>
                  </tr>
                  <template v-if="!closedSubs.has(r.key)">
                    <tr v-for="p in r.repeats" :key="p.key" class="bt-sub" :class="{ suggested: p.state !== 'yes' }" :style="tint(r.key)">
                      <td>
                        <span class="bt-name">
                          <span class="bt-subname">{{ p.name }}</span>
                          <select :value="p.every" :aria-label="`How often ${p.name} comes`" @change="setRepeat(p, { every: +$event.target.value })">
                            <option v-for="n in [3, 6, 12, 1]" :key="n" :value="n">{{ EVERY[n] }}</option>
                          </select>
                          <template v-if="p.state !== 'yes'">
                            <span class="bt-tag">Suggested</span>
                            <button type="button" class="bt-mini yes" title="Add it to your plan" @click="setRepeat(p, { state: 'yes' })">Add</button>
                          </template>
                          <button type="button" class="bt-x" :aria-label="p.state === 'yes' ? `Remove ${p.name}` : 'No thanks'" :title="p.state === 'yes' ? 'Remove from the plan' : 'No thanks: not a regular payment'" @click="dropRepeat(p)">✕</button>
                        </span>
                      </td>
                      <td class="plan"><input class="small" :value="num(p.amount)" :aria-label="`Amount for ${p.name}`" @change="repeatAmount(p, $event)" @keydown="blurOnEnter"></td>
                      <td v-for="(v, i) in p.values" :key="i" :class="cellClass(i)">{{ v ? num(v) : '' }}</td>
                      <td :colspan="calcs.length" class="bt-calc"></td>
                    </tr>
                    <tr v-for="it in r.items" :key="it.id" class="bt-sub" :style="tint(r.key)">
                      <td>
                        <span class="bt-name">
                          <span class="bt-subname">{{ it.name }}</span><span class="bt-tag you">you added</span>
                          <button type="button" class="bt-x" :aria-label="`Remove ${it.name}`" title="Remove" @click="removeItem(it)">✕</button>
                        </span>
                      </td>
                      <td></td>
                      <td v-for="(m, i) in MONTH_NAMES" :key="m" :class="cellClass(i)">{{ it.month === i + 1 ? num(it.amount) : '' }}</td>
                      <td :colspan="calcs.length" class="bt-calc"></td>
                    </tr>
                  </template>
                </template>
              </template>
            </template>
            <tr v-if="all" class="bt-addhead bt-noprint">
              <td :colspan="span"><button type="button" class="bt-plus" aria-label="New headline" @click="newHeadline">+</button><span>New headline</span></td>
            </tr>

            <tr class="bt-section">
              <td :colspan="span">
                <span class="bt-name">
                  <button type="button" class="bt-fold" :class="{ shut: folded.has('totals') }" :aria-expanded="!folded.has('totals')" @click="fold('totals')">▾</button>
                  <span>In, out and left over</span>
                </span>
              </td>
            </tr>
            <template v-if="!folded.has('totals')">
              <tr class="bt-total">
                <td>
                  <span class="bt-name">Money in
                    <button v-for="it in t.incomeItems" :key="it.id" type="button" class="bt-tag you" :title="`Remove ${it.name}`" @click="removeItem(it)">+ {{ it.name }} in {{ MONTH_NAMES[it.month - 1] }} ✕</button>
                  </span>
                </td>
                <td class="bt-num"><small>{{ all ? 'your real income' : 'with moves in' }}</small></td>
                <td v-for="(v, i) in t.moneyIn.values" :key="i" :class="cellClass(i, t.moneyIn.expected[i] ? 'expected' : '')" :title="t.moneyIn.expected[i] ? 'Your usual income' : null">{{ num(v) }}</td>
                <td v-for="(k, j) in calcs" :key="j" class="bt-calc">{{ calcText(t.moneyIn, k) }}</td>
              </tr>
              <tr class="bt-total">
                <td>Going out</td>
                <td class="bt-num"><small>{{ all ? '' : 'with moves out' }}</small></td>
                <td v-for="(v, i) in t.goingOut.values" :key="i" :class="cellClass(i)">{{ num(v) }}</td>
                <td v-for="(k, j) in calcs" :key="j" class="bt-calc">{{ calcText(t.goingOut, k) }}</td>
              </tr>
              <tr class="bt-total left">
                <td>Left over</td>
                <td></td>
                <td v-for="(v, i) in t.leftOver.values" :key="i" :class="cellClass(i, v < 0 ? 'short' : 'ok')">{{ numSigned(v) }}</td>
                <td v-for="(k, j) in calcs" :key="j" class="bt-calc" :class="calcValue(k, t.leftOver, t.states) < 0 ? 'short' : 'ok'">{{ calcValue(k, t.leftOver, t.states) < 0 ? '−' : '' }}{{ calcText(t.leftOver, k) }}</td>
              </tr>
              <tr class="bt-addrow bt-noprint">
                <td :colspan="span">
                  <form v-if="adding" class="bt-form" @submit.prevent="addItem">
                    <label>What<input id="bt-add-name" v-model="form.name" placeholder="Christmas gifts" maxlength="60"></label>
                    <label>Category<select v-model="form.category"><option v-for="c in categories" :key="c" :value="c">{{ c }}</option></select></label>
                    <label>Amount<input v-model="form.amount" inputmode="decimal" placeholder="3.000"></label>
                    <label>Month<select v-model="form.month"><option v-for="m in futureMonths" :key="m" :value="m">{{ LONG[m - 1] }}</option></select></label>
                    <button type="submit" class="primary">Add</button>
                    <button type="button" @click="adding = false">Cancel</button>
                  </form>
                  <button v-else-if="futureMonths.length" type="button" @click="openAdd">+ Add an expected payment</button>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
    <p v-if="t.hasPlan && !all" class="bt-foot help">Only categories with payments on this account. Your budget is for all accounts; here you see this account's part.</p>
  </div>
</template>
