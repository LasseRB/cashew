<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { rangeLabel } from '../lib/format.js'

// The month button in the header. Click it to pick one month, or click a month and
// then another to see the whole range. Quick choices sit underneath.
const props = defineProps({
  from: { type: String, required: true },
  to: { type: String, required: true },
  months: { type: Array, required: true }, // months with data, oldest first
})
const emit = defineEmits(['set-range'])

const open = ref(false)
const button = ref(null)
const pop = ref(null)
const start = ref(null) // first click of a range, waiting for the second
const hover = ref(null)

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const years = computed(() => {
  const first = +props.months[0].slice(0, 4)
  const last = +props.months.at(-1).slice(0, 4)
  const list = []
  for (let y = last; y >= first; y--) {
    list.push({ year: y, months: SHORT.map((name, i) => ({ id: `${y}-${String(i + 1).padStart(2, '0')}`, name })) })
  }
  return list
})
const has = (m) => props.months.includes(m)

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
const lastN = (n) => props.months[Math.max(0, props.months.length - n)]
const presets = computed(() =>
  [
    ['This month', latest.value, latest.value],
    ['Last 3 months', lastN(3), latest.value],
    ['Last 6 months', lastN(6), latest.value],
    ['Last 12 months', lastN(12), latest.value],
    ['All', props.months[0], latest.value],
  ].filter(([, a], k, all) => all.findIndex(([, b]) => b === a) === k), // drop repeats when data is short
)
const isPreset = (a, b) => a === props.from && b === props.to
function preset(a, b) {
  emit('set-range', a, b)
  close()
}

async function toggle() {
  if (open.value) return close()
  open.value = true
  start.value = null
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
      <p class="mp-hint" aria-live="polite">{{ start ? 'Now click the last month of the range.' : 'Click a month. Click another to show every month in between.' }}</p>
      <div v-for="y in years" :key="y.year" class="mp-year">
        <b>{{ y.year }}</b>
        <div class="mp-grid" @pointerleave="hover = null">
          <button
            v-for="m in y.months" :key="m.id" type="button" class="mp-month"
            :class="{ in: inRange(m.id), end: isEnd(m.id) }" :disabled="!has(m.id)"
            :aria-pressed="inRange(m.id)" :title="has(m.id) ? null : 'No payments fetched for this month'"
            @pointerenter="hover = m.id" @focus="hover = m.id" @click="pick(m.id)"
          >{{ m.name }}</button>
        </div>
      </div>
      <div class="mp-presets">
        <button
          v-for="[label, a, b] in presets" :key="label" type="button" :class="{ on: isPreset(a, b) }"
          :aria-pressed="isPreset(a, b)" @click="preset(a, b)"
        >{{ label }}</button>
      </div>
    </div>
  </div>
</template>
