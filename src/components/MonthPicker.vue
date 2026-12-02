<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { rangeLabel } from '../lib/format.js'

// The month button in the header. Click it to pick one month, or click a month and
// then another to see the whole range (the year can change in between). Click the year
// to pick all of it. Quick choices sit underneath.
const props = defineProps({
  from: { type: String, required: true },
  to: { type: String, required: true },
  months: { type: Array, required: true }, // every month you can pick, oldest first: from the first payment to now
  dataMonths: { type: Array, default: () => [] }, // months with payments fetched
})
const emit = defineEmits(['set-range'])

const open = ref(false)
const button = ref(null)
const pop = ref(null)
const start = ref(null) // first click of a range, waiting for the second
const hover = ref(null)

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// One year at a time, with arrows to go back and forth.
const firstYear = computed(() => +props.months[0].slice(0, 4))
const lastYear = computed(() => +props.months.at(-1).slice(0, 4))
const year = ref(lastYear.value)
const yearMonths = computed(() => SHORT.map((name, i) => ({ id: `${year.value}-${String(i + 1).padStart(2, '0')}`, name })))
const yearHasData = (y) => props.dataMonths.some((m) => m.startsWith(`${y}-`))
// The whole year (up to this month), as a range or as the end of one being picked.
function pickYear() {
  const months = props.months.filter((m) => m.startsWith(`${year.value}-`))
  if (!months.length) return
  if (start.value) return pick(start.value <= months[0] ? months.at(-1) : months[0])
  emit('set-range', months[0], months.at(-1))
  close()
}
const has = (m) => props.months.includes(m)
const hasData = (m) => props.dataMonths.includes(m)
const TOO_EARLY = 'Your bank has not given payments this far back'
const why = (m) =>
  m > props.months.at(-1) ? 'In the future' : m < props.months[0] ? TOO_EARLY : hasData(m) ? null : 'No payments fetched for this month'

// What is highlighted: the chosen range, or the one being picked.
const shown = computed(() => {
  if (!start.value) return [props.from, props.to]
  const other = hover.value ?? start.value
  return start.value <= other ? [start.value, other] : [other, start.value]
})
const inRange = (m) => m >= shown.value[0] && m <= shown.value[1]
const isEnd = (m) => m === shown.value[0] || m === shown.value[1]

function pick(m) {
  if (!start.value) {
    start.value = m
    emit('set-range', m, m) // one click already shows that month
  } else {
    emit('set-range', start.value, m)
    close()
  }
}

const latest = computed(() => props.months.at(-1))
const first = computed(() => props.months[0])
// The month n-1 before the latest, even if it can't be picked (that choice is then off).
function lastN(n) {
  const [y, m] = latest.value.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - n, 1))
  return d.toISOString().slice(0, 7)
}
// A whole year, from its first month you can pick.
const yearRange = (y) => [`${y}-01` < first.value ? first.value : `${y}-01`, `${y}-12` > latest.value ? latest.value : `${y}-12`]
// Quick choices: recent months, and whole years. "All" is everything fetched. A choice
// reaching before the first payment stays visible but can't be picked.
const presets = computed(() => {
  const y = lastYear.value
  const list = [
    ['This month', latest.value, latest.value],
    ['Last 3 months', lastN(3), latest.value],
    ['Last 6 months', lastN(6), latest.value],
    ['Last 12 months', lastN(12), latest.value],
    [`${y}`, ...yearRange(y)],
    [`${y - 1}`, ...yearRange(y - 1)],
    ['Last 2 years', lastN(24), latest.value],
    ['Last 3 years', lastN(36), latest.value],
    ['Last 5 years', lastN(60), latest.value],
    ['All fetched', first.value, latest.value],
  ]
  // Drop a choice that repeats an earlier one.
  return list
    .filter(([, a, b], k) => list.findIndex(([, c, d]) => c === a && d === b) === k)
    .map(([label, a, b]) => [label, a, b, a > b || a < first.value])
})
const isPreset = (a, b) => a === props.from && b === props.to
function preset(a, b) {
  emit('set-range', a, b)
  close()
}

async function toggle() {
  if (open.value) return close()
  open.value = true
  start.value = null
  year.value = +props.to.slice(0, 4)
  await nextTick()
  pop.value?.querySelector('.mp-month.end, .mp-month:not(:disabled)')?.focus()
}
function close(refocus = true) {
  if (!open.value) return
  open.value = false
  start.value = null
  hover.value = null
  if (refocus) button.value?.focus()
}
function onPointer(e) {
  if (!pop.value?.contains(e.target) && !button.value?.contains(e.target)) close(false)
}
watch(open, (on) => document[on ? 'addEventListener' : 'removeEventListener']('pointerdown', onPointer, true))
onUnmounted(() => document.removeEventListener('pointerdown', onPointer, true))

function keydown(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    if (start.value) start.value = null
    else close()
  }
}
</script>

<template>
  <div class="mp">
    <button
      ref="button" type="button" class="mp-button" aria-haspopup="dialog" :aria-expanded="open"
      :title="'Choose a month or a range of months'" @click="toggle"
    >{{ rangeLabel(from, to) }}</button>
    <div v-if="open" ref="pop" class="mp-pop" role="dialog" aria-label="Choose months" @keydown="keydown">
      <p class="mp-hint" aria-live="polite">{{ start ? 'Now click the last month of the range.' : 'Click a month, then another (in any year) for every month in between. Click the year for all of it. Faint months have no payments fetched; greyed-out ones are further back than your bank gave.' }}</p>
      <div class="mp-year">
        <div class="mp-yearbar">
          <button type="button" aria-label="Year before" :disabled="year <= firstYear" @click="year--"><AppIcon name="left" /></button>
          <button
            type="button" class="mp-yearname" :class="{ nodata: !yearHasData(year) }"
            :title="start ? `End the range in ${year}` : `Show all of ${year}`" @click="pickYear"
          >{{ year }}</button>
          <button type="button" aria-label="Year after" :disabled="year >= lastYear" @click="year++"><AppIcon name="right" /></button>
        </div>
        <div class="mp-grid" @pointerleave="hover = null">
          <button
            v-for="m in yearMonths" :key="m.id" type="button" class="mp-month"
            :class="{ in: inRange(m.id), end: isEnd(m.id), nodata: has(m.id) && !hasData(m.id) }" :disabled="!has(m.id)"
            :aria-pressed="inRange(m.id)" :title="why(m.id)"
            @pointerenter="hover = m.id" @focus="hover = m.id" @click="pick(m.id)"
          >{{ m.name }}</button>
        </div>
      </div>
      <div class="mp-presets">
        <button
          v-for="[label, a, b, off] in presets" :key="label" type="button" :class="{ on: isPreset(a, b) }"
          :aria-pressed="isPreset(a, b)" :disabled="off" :title="off ? TOO_EARLY : null" @click="preset(a, b)"
        >{{ label }}</button>
      </div>
    </div>
  </div>
</template>
