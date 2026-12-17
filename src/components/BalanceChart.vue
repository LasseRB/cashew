<script setup>
import { computed, onUnmounted, ref, useId, watch } from 'vue'
import { dailyBalances, monthAgainstLast, monthEndGuess, paymentsByDay, rangeStart, rangesFor, summary } from '../lib/balance.js'
import { calcValue } from '../lib/calcCard.js'
import { useAppSettings } from '../composables/useAppSettings.js'
import AppIcon from './AppIcon.vue'
import { dayLabel, dayName, kr, localToday, monthLabel, monthName, signed } from '../lib/format.js'

// "Your money over time" on Statistics: the balance day by day, the way a stock app shows a
// price. Over time: the last month, 3 months … up to the newest day we have. Month against
// month: the month picked in the header next to the month before it, both from the 1st.
const props = defineProps({
  transactions: { type: Array, required: true },
  account: { type: Object, required: true }, // with its balance today; 'all' adds them up
  asOf: { type: String, required: true }, // the newest day of the bank's data
  month: { type: String, required: true }, // the last month picked in the header
})

// Folded up to one line, so the rest of Statistics is right there. Kept in this browser.
const settings = useAppSettings()
const mode = ref('time')
const rangeId = ref('3M')
const hover = ref(null) // the day pointed at, by index; null shows the newest day
watch([mode, rangeId, () => props.account.id, () => props.month], () => (hover.value = null))

const series = computed(() => dailyBalances(props.transactions, { account: props.account.id, balance: props.account.balance, asOf: props.asOf }))
const byDay = computed(() => paymentsByDay(props.transactions, { account: props.account.id, asOf: props.asOf }))
const ranges = computed(() => rangesFor(series.value.days[0], props.asOf))
const range = computed(() => ranges.value.find((r) => r.id === rangeId.value) ?? ranges.value.at(-1))
const enough = computed(() => series.value.days.length > 1)

// Over time: the days in the range.
const span = computed(() => {
  const { days, values } = series.value
  const start = range.value.months ? rangeStart(props.asOf, range.value.months) : days[0]
  const from = Math.max(0, days.findIndex((d) => d >= start))
  return { days: days.slice(from), values: values.slice(from) }
})
// Month against month. Last month's line stays whole; this one ends on the newest day.
const cmp = computed(() => monthAgainstLast(series.value, props.month))
const isMonth = computed(() => mode.value === 'month')
const isCurrent = computed(() => props.month === props.asOf.slice(0, 7))
const shortMonth = (m) => monthName(m).slice(0, 3)
const fullName = (m) => (m.slice(0, 4) === props.asOf.slice(0, 4) ? monthName(m) : monthLabel(m))

// Up when you have more than at the start (or than the same day last month).
const ahead = computed(() => {
  if (!isMonth.value) return span.value.values.at(-1) >= span.value.values[0]
  const { now, last } = cmp.value
  if (!last || !now.length) return true
  return now.at(-1) >= last[Math.min(now.length, last.length) - 1]
})

// Size: the chart draws in real pixels, so text and lines stay crisp at any width.
const box = ref(null)
const size = ref({ w: 600, h: 260 })
const sizer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([e]) => (size.value = { w: e.contentRect.width, h: e.contentRect.height }))
watch(box, (el, old) => {
  if (old) sizer?.unobserve(old)
  if (el) sizer?.observe(el)
})
onUnmounted(() => sizer?.disconnect())

const TOP = 22
const BOTTOM = 8
const points = (vs, x, y) => vs.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('L')
const count = computed(() => (isMonth.value ? 31 : span.value.values.length))

const geo = computed(() => {
  const { w: W, h: H } = size.value
  const lines = isMonth.value ? [cmp.value.now, cmp.value.last ?? []] : [span.value.values]
  const flat = lines.flat()
  let lo = Math.min(...flat)
  let hi = Math.max(...flat)
  const pad = (hi - lo) * 0.08 || Math.max(500, Math.abs(hi) * 0.05)
  lo -= pad
  hi += pad
  const x = (i) => (count.value > 1 ? (i / (count.value - 1)) * W : W / 2)
  const y = (v) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOTTOM)
  const grid = [0.25, 0.5, 0.75].map((f) => {
    const v = lo + (hi - lo) * f
    return { y: y(v), label: `${v < 0 ? '−' : ''}${kr(v)}` }
  })
  // Dots on days with a big payment: a quarter of the chart's height, and at least 1.000 kr.
  const big = Math.max(1000, (hi - lo) * 0.25)
  const dots = (days, vs, faint) => days.flatMap((d, i) => {
    const top = byDay.value.get(d)?.[0]
    return top && Math.abs(top.amount) >= big ? [{ cx: x(i), cy: y(vs[i]), faint, inn: top.amount > 0 }] : []
  })
  if (!isMonth.value) {
    const { days, values } = span.value
    const line = `M${points(values, x, y)}`
    return { W, H, x, y, grid, zero: lo < 0 ? y(0) : null, start: y(values[0]), line, area: `${line}L${x(values.length - 1)},${H}L0,${H}Z`, dots: dots(days, values, false) }
  }
  const { now, last, month, before } = cmp.value
  const daysOf = (m, n) => Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)
  const line = now.length ? `M${points(now, x, y)}` : ''
  return {
    W, H, x, y, grid, zero: lo < 0 ? y(0) : null,
    line, area: now.length ? `${line}L${x(now.length - 1)},${H}L0,${H}Z` : '',
    last: last ? `M${points(last, x, y)}` : '',
    lastEnd: last ? { x: x(last.length - 1), y: y(last.at(-1)) } : null,
    nowEnd: now.length ? { x: x(now.length - 1), y: y(now.at(-1)) } : null,
    dots: [...(last ? dots(daysOf(before, last.length), last, true) : []), ...dots(daysOf(month, now.length), now, false)],
  }
})

// The big number at the top: the day pointed at, or the newest day.
const today = localToday()
const pct = (a, b) => (a > 0 ? ((b - a) / a) * 100 : null)
const pctText = (p) => (p === null ? '' : ` (${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1).replace('.', ',')} %)`)
const head = computed(() => {
  const name = props.account.id === 'all' ? '' : `, ${props.account.name}`
  if (!isMonth.value) {
    const { days, values } = span.value
    const i = hover.value ?? values.length - 1
    const diff = values[i] - values[0]
    return {
      label: hover.value === null ? dayName(days[i], today) : dayLabel(days[i]),
      value: values[i], calc: `Balance, ${dayLabel(days[i])}${name}`,
      pill: `${diff >= 0 ? '▲' : '▼'} ${signed(diff)}${pctText(pct(values[0], values[i]))}`, up: diff >= 0,
      words: hover.value === null ? range.value.words : `since ${dayLabel(days[0])}`,
    }
  }
  const { now, last, month, before } = cmp.value
  const d = hover.value ?? now.length - 1
  if (d < now.length) {
    const day = `${month}-${String(d + 1).padStart(2, '0')}`
    const base = { label: hover.value === null && isCurrent.value ? dayName(day, today) : dayLabel(day), value: now[d], calc: `Balance, ${dayLabel(day)}${name}` }
    if (!last) return { ...base, pill: '', words: `No payments from ${fullName(before)} to compare with.` }
    const k = Math.min(d, last.length - 1)
    const diff = now[d] - last[k]
    return { ...base, pill: `${diff >= 0 ? '▲' : '▼'} ${kr(diff)} ${diff >= 0 ? 'more' : 'less'}`, up: diff >= 0, words: `than on ${dayLabel(`${before}-${String(k + 1).padStart(2, '0')}`)}` }
  }
  const k = Math.min(d, (last?.length ?? 1) - 1)
  const day = `${before}-${String(k + 1).padStart(2, '0')}`
  return { label: dayLabel(day), value: last?.[k] ?? 0, calc: `Balance, ${dayLabel(day)}${name}`, pill: '', words: `${fullName(month)} hasn't got this far yet.` }
})

// What the label over the chart says while you point.
const tip = computed(() => {
  if (hover.value === null) return null
  const i = hover.value
  const g = geo.value
  const left = Math.min(Math.max(g.x(i), 90), g.W - 90)
  if (!isMonth.value) {
    const day = span.value.days[i]
    const pays = (byDay.value.get(day) ?? []).filter((t) => Math.abs(t.amount) >= 500).slice(0, 2)
    return { left, text: pays.length ? `${dayLabel(day)}: ${pays.map((t) => `${t.name} ${signed(t.amount)}`).join(', ')}` : dayLabel(day) }
  }
  const { now, last, month, before } = cmp.value
  const bits = []
  if (i < now.length) bits.push(`${i + 1} ${shortMonth(month)}: ${kr(now[i])}`)
  if (last && i < last.length) bits.push(`${i + 1} ${shortMonth(before)}: ${kr(last[i])}`)
  return { left, text: bits.join(', ') }
})
const marker = computed(() => {
  if (hover.value === null) return null
  const i = hover.value
  const g = geo.value
  if (!isMonth.value) return { x: g.x(i), dots: [{ y: g.y(span.value.values[i]), main: true }] }
  const { now, last } = cmp.value
  return { x: g.x(i), dots: [...(last && i < last.length ? [{ y: g.y(last[i]) }] : []), ...(i < now.length ? [{ y: g.y(now[i]), main: true }] : [])] }
})

// Labels under the chart, placed where their day is.
const axis = computed(() => {
  const g = geo.value
  if (isMonth.value) return [1, 8, 15, 22, 31].map((d) => ({ left: g.x(d - 1), text: ordinal(d) }))
  const { days } = span.value
  const long = days.length > 200 // over about half a year, months; else days ("18 Sep")
  const years = days[0].slice(0, 4) !== days.at(-1).slice(0, 4)
  return [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const i = Math.round(f * (days.length - 1))
    const d = days[i]
    const text = long ? `${shortMonth(d.slice(0, 7))}${years ? ` '${d.slice(2, 4)}` : ''}` : dayLabel(d).replace(/(\w{3})\w*$/, '$1')
    return { left: g.x(i), text }
  })
})
const ordinal = (n) => `${n}${[11, 12, 13].includes(n) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`

// The four numbers under the chart.
const tiles = computed(() => {
  const name = props.account.id === 'all' ? '' : `, ${props.account.name}`
  if (!isMonth.value) {
    const s = summary(span.value.days, span.value.values)
    return [
      { label: 'Highest', value: s.high.value, text: kr(s.high.value), note: dayLabel(s.high.day) },
      { label: 'Lowest', value: s.low.value, text: `${s.low.value < 0 ? '−' : ''}${kr(s.low.value)}`, note: dayLabel(s.low.day), short: s.low.value < 0 },
      { label: 'Average', value: s.average, text: kr(s.average), note: 'On a typical day' },
      { label: 'Change', value: s.change, text: signed(s.change), note: range.value.words },
    ].map((t) => ({ ...t, calc: `${t.label} balance, ${range.value.words}${name}` }))
  }
  const { now, last, month, before } = cmp.value
  if (!now.length) return []
  const n = now.length
  const by = last ? last[Math.min(n, last.length) - 1] : null
  const out = [
    { label: 'Change since the 1st', value: now.at(-1) - now[0], text: signed(now.at(-1) - now[0]), note: last ? `By now in ${fullName(before)}: ${signed(by - last[0])}` : '' },
    { label: 'Lowest so far', value: Math.min(...now), text: kr(Math.min(...now)), note: last ? `Same days in ${fullName(before)}: ${kr(Math.min(...last.slice(0, n)))}` : '' },
  ]
  if (last) out.push({ label: `${fullName(before)} ended at`, value: last.at(-1), text: kr(last.at(-1)), note: dayLabel(`${before}-${last.length}`) })
  const guess = isCurrent.value && n < 28 ? monthEndGuess(cmp.value) : null
  if (guess !== null) out.push({ label: 'Month end, if it goes like last', value: guess, text: kr(guess), note: `${kr(guess - last.at(-1))} ${guess >= last.at(-1) ? 'more' : 'less'} than ${fullName(before)} ended with` })
  return out.map((t) => ({ ...t, calc: `${t.label}, ${fullName(month)}${name}` }))
})

// Pointing: hover with a mouse, press and drag on a phone, or the arrow keys.
function point(e) {
  const r = box.value.getBoundingClientRect()
  const f = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1)
  hover.value = Math.round(f * (count.value - 1))
}
function step(by) {
  const last = count.value - 1
  hover.value = Math.min(Math.max((hover.value ?? last) + by, 0), last)
}
const gradient = `bc-${useId()}`
</script>

<template>
  <section class="frame bc" aria-labelledby="bc-title">
    <div class="fhead bc-head">
      <h2 id="bc-title">Your money<span class="bc-long"> over time</span></h2>
      <span v-if="settings.balanceFolded && enough" class="bc-mini" v-bind="calcValue(head.calc, head.value)">
        <b :class="{ short: head.value < 0 }">{{ head.value < 0 ? '−' : '' }}{{ kr(head.value) }}</b>
        <span v-if="head.pill" class="bc-pill" :class="head.up ? 'gain' : 'drop'">{{ head.pill }}</span><small class="help">{{ head.words }}</small>
      </span>
      <small v-else class="bc-sub">What you had at the end of each day</small>
      <button class="bc-fold" :aria-expanded="!settings.balanceFolded" aria-controls="bc-body" @click="settings.balanceFolded = !settings.balanceFolded">
        <AppIcon :name="settings.balanceFolded ? 'chevronDown' : 'up'" />{{ settings.balanceFolded ? 'Show chart' : 'Hide chart' }}
      </button>
    </div>
    <div v-if="!settings.balanceFolded" id="bc-body" class="bc-body">
    <div class="panel">
      <div v-if="!enough" class="empty">The chart starts once there are payments from more than one day.</div>
      <template v-else>
        <div class="bc-top">
          <div v-bind="calcValue(head.calc, head.value)">
            <div class="bc-label">{{ head.label }}</div>
            <div class="bc-big" :class="{ short: head.value < 0 }">{{ head.value < 0 ? '−' : '' }}{{ kr(head.value) }}</div>
            <div class="bc-change"><span v-if="head.pill" class="bc-pill" :class="head.up ? 'gain' : 'drop'">{{ head.pill }}</span><span>{{ head.words }}</span></div>
          </div>
          <div class="bc-controls">
            <div class="tabs" role="group" aria-label="Chart">
              <button :class="{ on: !isMonth }" :aria-pressed="!isMonth" @click="mode = 'time'">Over time</button>
              <button :class="{ on: isMonth }" :aria-pressed="isMonth" @click="mode = 'month'">{{ isCurrent ? 'This month vs last' : `${shortMonth(cmp.month)} vs ${shortMonth(cmp.before)}` }}</button>
            </div>
            <div v-if="!isMonth" class="tabs" role="group" aria-label="Time range">
              <button v-for="r in ranges" :key="r.id" :class="{ on: r === range }" :aria-pressed="r === range" :title="r.words" @click="rangeId = r.id">{{ r.id }}</button>
            </div>
          </div>
        </div>

        <div
          ref="box" class="bc-chart" :class="ahead ? 'gain' : 'drop'" tabindex="0"
          :aria-label="`Balance chart. ${head.label}: ${kr(head.value)}. Use the arrow keys to move between days.`"
          @pointermove="point" @pointerdown="point" @pointerleave="hover = null" @blur="hover = null"
          @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.esc="hover = null"
        >
          <svg :width="geo.W" :height="geo.H" aria-hidden="true">
            <defs><linearGradient :id="gradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="bc-stop" stop-opacity=".22" /><stop offset="1" class="bc-stop" stop-opacity="0" /></linearGradient></defs>
            <g v-for="l in geo.grid" :key="l.label">
              <line x1="0" :x2="geo.W" :y1="l.y" :y2="l.y" class="bc-grid" />
              <text x="4" :y="l.y - 4" class="bc-amount">{{ l.label }}</text>
            </g>
            <line v-if="geo.zero !== null" x1="0" :x2="geo.W" :y1="geo.zero" :y2="geo.zero" class="bc-zero" />
            <line v-if="!isMonth" x1="0" :x2="geo.W" :y1="geo.start" :y2="geo.start" class="bc-startline" />
            <template v-if="isMonth && geo.last">
              <path :d="geo.last" class="bc-last" />
              <text :x="geo.lastEnd.x - 4" :y="geo.lastEnd.y - 8" text-anchor="end" class="bc-amount">{{ shortMonth(cmp.before) }}</text>
            </template>
            <path :d="geo.area" :fill="`url(#${gradient})`" />
            <path :d="geo.line" class="bc-line" />
            <template v-if="isMonth && geo.nowEnd">
              <circle :cx="geo.nowEnd.x" :cy="geo.nowEnd.y" r="3.5" class="bc-end" />
              <text v-if="geo.nowEnd.x < geo.W - 50" :x="geo.nowEnd.x + 8" :y="geo.nowEnd.y + 4" class="bc-today">{{ isCurrent ? 'Today' : shortMonth(cmp.month) }}</text>
            </template>
            <circle v-for="(d, k) in geo.dots" :key="k" :cx="d.cx" :cy="d.cy" :r="d.faint ? 3 : 4" class="bc-dot" :class="{ faint: d.faint, inn: d.inn }" />
            <template v-if="marker">
              <line :x1="marker.x" :x2="marker.x" :y1="TOP - 8" :y2="geo.H" class="bc-cursor" />
              <circle v-for="(d, k) in marker.dots" :key="k" :cx="marker.x" :cy="d.y" :r="d.main ? 5 : 4" :class="d.main ? 'bc-end' : 'bc-lastdot'" />
            </template>
          </svg>
          <div v-if="!isMonth" class="bc-starttag" :style="{ top: `${geo.start}px` }">Where you started</div>
          <div v-if="tip" class="bc-tip" :style="{ left: `${tip.left}px` }">{{ tip.text }}</div>
        </div>
        <div class="bc-axis"><span v-for="(a, k) in axis" :key="k" :style="{ left: `${a.left}px` }">{{ a.text }}</span></div>

        <div class="bc-legend">
          <template v-if="isMonth">
            <span><i class="key-now" :class="ahead ? 'gain' : 'drop'"></i>{{ fullName(cmp.month) }}</span>
            <span v-if="cmp.last"><i class="key-last"></i>{{ fullName(cmp.before) }}, toned down</span>
          </template>
          <span v-else><i class="key-start"></i>Where you started this period</span>
          <span><i class="key-dot"></i>Big payments. Point at a day to see it.</span>
        </div>
      </template>
    </div>
    <div v-if="enough && tiles.length" class="bc-tiles">
      <div v-for="t in tiles" :key="t.label" class="panel" v-bind="calcValue(t.calc, t.value)">
        <span>{{ t.label }}</span><b :class="{ short: t.short }">{{ t.text }}</b><small>{{ t.note }}</small>
      </div>
    </div>
    </div>
    <small v-if="!settings.balanceFolded" class="ffoot help">Worked out from your balance today and the payments since. Moves between your own accounts don't change "All accounts".</small>
  </section>
</template>
