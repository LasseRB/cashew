<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { colorVar } from '../lib/colors.js'
import { UNSORTED, niceStep } from '../lib/finance.js'
import { initials, kr, monthLabel, monthName as longMonth, periodName, signed } from '../lib/format.js'
import AppIcon from './AppIcon.vue'
import BalanceChart from './BalanceChart.vue'
import DashGrid from './DashGrid.vue'
import ReviewBanner from './ReviewBanner.vue'
import { calcPeriod, calcValue } from '../lib/calcCard.js'

const props = defineProps({
  stats: { type: Object, required: true }, // from finance.statistics()
  month: { type: String, required: true },
  account: { type: Object, required: true },
  soFar: { type: Number, default: null },
  categoryColor: { type: Function, required: true },
  layout: { type: Array, default: null }, // your card layout, saved in this browser
  from: { type: String, required: true }, // first month chosen in the header
  transactions: { type: Array, required: true }, // every payment, for the balance chart
  asOf: { type: String, required: true },
})
defineEmits(['show-category', 'update:layout', 'review'])

// The cards and where they start (columns out of 12).
const CARDS = [
  { id: 'totals', label: 'Totals', x: 0, w: 12 },
  { id: 'where', label: 'Where it went', x: 0, w: 7 },
  { id: 'inout', label: 'In and out by month', x: 7, w: 5 },
  { id: 'changes', label: 'Biggest changes', x: 7, w: 5 },
  { id: 'places', label: 'Where you paid the most', x: 7, w: 5 },
  { id: 'trends', label: 'Each category, month by month', x: 0, w: 12 },
]

const isAll = computed(() => props.account.id === 'all')
const s = computed(() => props.stats)
// With months from more than one year, names carry the year ("Nov '25").
const spansYears = computed(() => s.value.months[0].slice(0, 4) !== s.value.months.at(-1).slice(0, 4))
const monthName = (m) => (spansYears.value ? monthLabel(m) : longMonth(m))
const asShort = (m) => `${longMonth(m).slice(0, 3)}${spansYears.value ? ` '${m.slice(2, 4)}` : ''}`
// The months added up ("November", "September to November") and the ones before them.
const name = computed(() => periodName(props.from, props.month))
const previousName = computed(() => (s.value.before ? periodName(s.value.before[0], s.value.before.at(-1)) : null))
const latestName = computed(() => monthName(props.month)) // the last month, in the month-by-month cards

// Names for these numbers in the calculator: "You spent, November 2026".
const calcName = (what, from = props.from, to = props.month) => `${what}, ${calcPeriod(from, to, props.account)}`
const first = computed(() => s.value.months[0])
// Label as many months as fit (about 44px each), counting back from the latest so it
// always has its name and the gaps stay even.
const plot = ref(null)
const plotWidth = ref(0)
const sizer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([e]) => (plotWidth.value = e.contentRect.width))
watch(plot, (el, old) => {
  if (old) sizer?.unobserve(old)
  if (el) sizer?.observe(el)
})
onUnmounted(() => sizer?.disconnect())
const labelEvery = computed(() => {
  const n = s.value.months.length
  const fit = plotWidth.value ? Math.max(1, Math.floor(plotWidth.value / 44)) : 12
  return Math.max(1, Math.ceil(n / Math.min(fit, 12)))
})
const showLabel = (k) => (s.value.months.length - 1 - k) % labelEvery.value === 0
// Gridline amounts in full ("40.000"), or short ("40k") when the card is narrow (see CSS).
const shortAmount = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : `${v}`)

// Category colours; "Needs sorting" keeps its stripes, no colour is grey.
function paint(category) {
  if (category === UNSORTED) return { dot: 'sorting', bar: 'sorting' }
  const c = colorVar(props.categoryColor(category))
  return { dot: c, bar: c }
}

const spentLine = computed(() => {
  const { previousOut, summary } = s.value
  if (previousOut === null) return 'Spending and bills'
  const diff = summary.moneyOut - previousOut
  if (Math.round(diff) === 0) return `The same as ${props.soFar ? 'by now in ' : ''}${previousName.value}`
  return `${kr(diff)} ${diff > 0 ? 'more' : 'less'} than ${props.soFar ? 'by now in' : 'in'} ${previousName.value}`
})
const keptLine = computed(() => {
  const { kept, summary } = s.value
  if (kept === null) return summary.moneyOut ? 'Nothing came in' : 'No payments'
  return kept >= 0 ? `You kept ${Math.round(kept * 100)}% of what came in` : 'More went out than came in'
})

const maxCategory = computed(() => Math.max(1, ...s.value.categories.map((c) => c.value)))
const share = (v) => (s.value.summary.moneyOut ? Math.round((v / s.value.summary.moneyOut) * 100) : 0)
const changeText = (c) => (c.change === null ? '' : Math.round(c.change) === 0 ? 'Same' : signed(c.change))

// In and out by month: round gridlines above the biggest bar.
const chart = computed(() => {
  const max = Math.max(1, ...s.value.perMonth.flatMap((m) => [m.moneyIn, m.moneyOut]))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const lines = []
  for (let v = step; v <= top; v += step) lines.push({ value: v, at: `${(v / top) * 100}%` })
  const pct = (v) => `${(v / top) * 100}%`
  return { lines, bars: s.value.perMonth.map((m) => ({ ...m, inH: pct(m.moneyIn), outH: pct(m.moneyOut) })) }
})

function explain(c) {
  const before = previousName.value
  const ratio = c.previous ? c.value / c.previous : null
  const head = !c.previous
    ? `Nothing in ${before}.`
    : ratio >= 2
      ? `${ratio >= 2.95 ? Math.round(ratio) : ratio.toFixed(1)} times ${before}.`
      : `${Math.round((ratio - 1) * 100)}% more than ${before}.`
  return c.biggest ? `${head} Biggest payment: ${c.biggest.name}, ${kr(c.biggest.value)}.` : head
}

// Trend rows: most changed first, or biggest first.
const order = ref('changed')
const trends = computed(() => {
  const rows = s.value.trends.filter((c) => c.vsAverage !== null)
  return order.value === 'changed'
    ? [...rows].sort((a, b) => Math.abs(b.vsAverage) - Math.abs(a.vsAverage) || b.latest - a.latest)
    : [...rows].sort((a, b) => b.latest - a.latest)
})
const trendRow = (c) => {
  const max = Math.max(...c.values, 1)
  const scale = Math.max(c.latest, c.average) * 1.15 || 1
  const pct = Math.round(c.vsAverage * 100)
  return {
    heights: c.values.map((v) => `${Math.max(3, Math.round((v / max) * 30))}px`),
    tip: c.values.map((v, k) => `${monthName(s.value.months[k])} ${kr(v)}`).join(', '),
    avgW: `${(c.average / scale) * 100}%`,
    nowW: `${(c.latest / scale) * 100}%`,
    pct,
    label: pct === 0 ? 'As usual' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`,
    stands: Math.abs(pct) >= 25,
  }
}
</script>

<template>
  <div class="stats-view">
    <div class="sv-title">
      <div>
        <small class="help">{{ isAll ? 'All accounts' : account.name }}{{ previousName ? ` · compared with ${previousName}` : '' }}</small>
        <h1>{{ soFar ? `${name} so far` : `${name} in numbers` }}</h1>
      </div>
      <slot name="months" />
      <small class="sv-hint help">Drag a card by <AppIcon name="grip" /> to move it.<button v-if="layout" class="link" @click="$emit('update:layout', null)">Reset layout</button></small>
    </div>

    <ReviewBanner
      class="sv-review" :title="soFar ? `How ${name} is going` : `How ${name} went`" :mood="s.summary.change >= 0 ? 'calm' : 'busy'"
      text="A short look back, page by page: in and out, where it went, your habits, and the months before."
      @open="$emit('review')"
    />
    <BalanceChart :transactions="transactions" :account="account" :as-of="asOf" :month="month" />
    <DashGrid :cards="CARDS" :layout="layout" @update:layout="$emit('update:layout', $event)">
      <template #totals>
        <section class="frame" aria-labelledby="sv-totals">
          <div class="fhead"><h2 id="sv-totals">Totals</h2></div>
          <div class="sv-tiles">
            <div class="panel" v-bind="calcValue(calcName('You spent'), s.summary.moneyOut, 'out')"><span>You spent</span><b>{{ kr(s.summary.moneyOut) }}</b><small>{{ spentLine }}</small></div>
            <div class="panel" v-bind="calcValue(calcName('Came in'), s.summary.moneyIn, 'in')"><span>Came in</span><b>{{ kr(s.summary.moneyIn) }}</b><small>Salary and other money from outside</small></div>
            <div class="panel" v-bind="calcValue(calcName('Left over'), s.summary.inMinusOut)">
              <span>Left over</span><b :class="{ in: s.summary.inMinusOut >= 0, short: s.summary.inMinusOut < 0 }">{{ signed(s.summary.inMinusOut) }}</b>
              <small>{{ keptLine }}</small>
            </div>
          </div>
        </section>
      </template>

      <template #where>
        <section class="frame sv-where" aria-labelledby="sv-where">
          <div class="fhead"><h2 id="sv-where">Where it went</h2><small v-if="previousName">Change from {{ previousName }}</small></div>
          <div class="panel sv-list">
            <button
              v-for="c in s.categories" :key="c.name" class="sv-cat" :class="{ quiet: !c.value }" v-bind="calcValue(calcName(c.name), c.value, 'out')"
              :title="`${c.name}: ${kr(c.value)}, ${share(c.value)}% of your spending. Click to see the payments.`"
              @click="$emit('show-category', c.name)"
            >
              <span class="sv-name"><i class="dot" :class="{ sorting: paint(c.name).dot === 'sorting', none: !paint(c.name).dot }" :style="paint(c.name).dot !== 'sorting' && { background: paint(c.name).dot }"></i>{{ c.name }}</span>
              <span class="sv-track"><i :class="{ sorting: paint(c.name).bar === 'sorting' }" :style="{ width: `${(c.value / maxCategory) * 100}%`, background: paint(c.name).bar !== 'sorting' ? paint(c.name).bar : null }"></i></span>
              <b>{{ kr(c.value) }}</b>
              <small :class="{ rise: c.change > 500 }">{{ changeText(c) }}</small>
            </button>
            <div v-if="!s.categories.length" class="empty">No spending in {{ name }}.</div>
          </div>
          <small class="ffoot help">Bars use your category colours. Click a category to see its payments.</small>
        </section>
      </template>

      <template #inout>
        <section class="frame" aria-labelledby="sv-inout">
          <div class="fhead">
            <h2 id="sv-inout">In and out by month</h2>
            <span class="sv-legend"><span><i class="in-key"></i>Came in</span><span><i class="out-key"></i>Spent</span></span>
          </div>
          <div class="panel sv-chart">
            <div ref="plot" class="sv-plot">
              <div v-for="l in chart.lines" :key="l.value" class="sv-grid" :style="{ bottom: l.at }"><small><span class="full">{{ kr(l.value).replace(' kr', '') }}</span><span class="short">{{ shortAmount(l.value) }}</span></small></div>
              <div v-for="(m, k) in chart.bars" :key="m.month" class="sv-month">
                <i class="in-bar" v-bind="calcValue(calcName('Came in', m.month, m.month), m.moneyIn, 'in')" :style="{ height: m.inH }" :title="`${monthName(m.month)}: ${kr(m.moneyIn)} came in`"></i>
                <i class="out-bar" v-bind="calcValue(calcName('Spent', m.month, m.month), m.moneyOut, 'out')" :class="{ now: k === chart.bars.length - 1 }" :style="{ height: m.outH }" :title="`${monthName(m.month)}: ${kr(m.moneyOut)} spent`"></i>
              </div>
            </div>
            <div class="sv-axis"><span v-for="(m, k) in chart.bars" :key="m.month" :class="{ now: k === chart.bars.length - 1 }">{{ showLabel(k) ? asShort(m.month) : '' }}</span></div>
          </div>
          <small class="ffoot help">{{ soFar ? 'Earlier months count the same days. ' : '' }}Moves between your own accounts are left out.</small>
        </section>
      </template>

      <template #changes>
        <section class="frame" aria-labelledby="sv-changes">
          <div class="fhead"><h2 id="sv-changes">Biggest changes</h2></div>
          <div class="panel sv-changes">
            <div v-for="c in s.changes" :key="c.name" v-bind="calcValue(calcName(`${c.name} change from ${previousName}`), c.change)">
              <div class="sv-change-head">
                <strong><i class="dot" :class="{ none: !paint(c.name).dot }" :style="{ background: paint(c.name).dot }"></i>{{ c.name }}</strong>
                <b>{{ signed(c.change) }}</b>
              </div>
              <small>{{ explain(c) }}</small>
            </div>
            <div v-if="!s.changes.length" class="empty">{{ previousName ? `No category went up since ${previousName}.` : 'Nothing to compare with yet.' }}</div>
          </div>
        </section>
      </template>

      <template #places>
        <section class="frame" aria-labelledby="sv-places">
          <div class="fhead"><h2 id="sv-places">Where you paid the most</h2></div>
          <ol class="panel sv-places">
            <li v-for="p in s.places" :key="p.name" v-bind="calcValue(calcName(p.name), p.value, 'out')">
              <span class="ava" :class="{ tint: paint(p.category).dot && p.category !== UNSORTED }" :style="paint(p.category).dot && p.category !== UNSORTED ? { '--tint': paint(p.category).dot } : null">{{ initials(p.name) }}</span>
              <span class="sv-place"><strong>{{ p.name }}</strong><small>{{ p.category }} · {{ p.count === 1 ? 'once' : `${p.count} times` }}</small></span>
              <b>{{ kr(p.value) }}</b>
            </li>
            <li v-if="!s.places.length" class="empty">No spending in {{ name }}.</li>
          </ol>
        </section>
      </template>

      <template #trends>
        <section class="frame" aria-labelledby="sv-trends">
          <div class="fhead">
            <h2 id="sv-trends">Each category, month by month</h2>
            <div v-if="trends.length" class="tabs" role="group" aria-label="Order">
              <button :class="{ on: order === 'changed' }" :aria-pressed="order === 'changed'" @click="order = 'changed'">Most changed first</button>
              <button :class="{ on: order === 'big' }" :aria-pressed="order === 'big'" @click="order = 'big'">Biggest first</button>
            </div>
          </div>
          <div class="panel sv-trends">
            <template v-if="trends.length">
              <div class="sv-trow sv-thead">
                <span>Category</span><span>{{ s.months.length > 4 ? `${asShort(first)} – ${asShort(month)}` : s.months.map(asShort).join(' · ') }}</span><span>Compared with its usual month</span>
                <span>{{ latestName }}</span><span>vs {{ s.months.length }}-month average</span>
              </div>
              <div v-for="c in trends" :key="c.name" v-bind="calcValue(calcName(c.name, month, month), c.latest, 'out')" class="sv-trow" :class="{ stands: trendRow(c).stands }" :style="paint(c.name).bar && paint(c.name).bar !== 'sorting' ? { '--tint': paint(c.name).bar } : null">
                <span class="sv-name"><i class="dot" :class="{ sorting: paint(c.name).dot === 'sorting', none: !paint(c.name).dot }" :style="paint(c.name).dot !== 'sorting' && { background: paint(c.name).dot }"></i>{{ c.name }}</span>
                <span class="sv-mini" :class="{ many: c.values.length > 24 }" :title="trendRow(c).tip">
                  <i v-for="(h, k) in trendRow(c).heights" :key="k" :class="{ now: k === c.values.length - 1, sorting: paint(c.name).bar === 'sorting' }" :style="{ height: h }"></i>
                </span>
                <span class="sv-vs"><i class="cur" :class="{ sorting: paint(c.name).bar === 'sorting' }" :style="{ width: trendRow(c).nowW }"></i><i class="avg" :style="{ left: trendRow(c).avgW }" :title="`Usual month: ${kr(c.average)}`"></i></span>
                <b>{{ kr(c.latest) }}</b>
                <span><span class="sv-pill" :class="{ hot: trendRow(c).pct >= 25 }">{{ trendRow(c).label }}</span></span>
              </div>
            </template>
            <div v-else class="empty">Comparisons start once there is more than one month of payments.</div>
          </div>
          <small v-if="trends.length" class="ffoot help">Bar: {{ latestName }}{{ soFar ? ' so far' : '' }}. Dark tick: the category's usual month (its average). Hover the small bars for the amounts.</small>
        </section>
      </template>
    </DashGrid>
  </div>
</template>
