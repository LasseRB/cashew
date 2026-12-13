<script setup>
// How a month (or several) went, as short pages over the moving warp pattern: in and out,
// where the money went, a regular place and the biggest payment, which days you pay most,
// small payments that add up, and the months before. Pages without anything to show are left out. The colours follow the month: cool
// blues when more came in than went out, warm purples and pinks when more went out.
// Full screen on phones, a tall card elsewhere. Tap the sides or use the arrow keys.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { dayLabel, kr, periodName, rangeLabel, signed } from '../lib/format.js'
import { MOOD_WARP } from '../lib/warp.js'
import AppIcon from './AppIcon.vue'
import WarpBackground from './WarpBackground.vue'

const props = defineProps({
  review: { type: Object, default: null }, // from monthReview (src/lib/review.js); null when closed
  accountName: { type: String, default: null }, // null for all accounts together
})
const emit = defineEmits(['close', 'show-months', 'sort'])

const page = ref(0)
const dialog = ref(null)
let returnTo = null

watch(
  () => props.review,
  async (open, was) => {
    if (open && !was) {
      page.value = 0
      returnTo = document.activeElement
      document.body.style.overflow = 'hidden'
      await nextTick()
      dialog.value?.focus({ preventScroll: true })
    } else if (!open && was) {
      document.body.style.overflow = ''
      returnTo?.focus?.()
    }
  },
)
onUnmounted(() => (document.body.style.overflow = ''))

const step = (by) => {
  const next = page.value + by
  if (next >= 0 && next < pages.value.length) page.value = next
}
function onKey(e) {
  if (e.key === 'Escape') emit('close')
  else if (e.key === 'ArrowRight') step(1)
  else if (e.key === 'ArrowLeft') step(-1)
}

const r = computed(() => props.review)
// The pages this review has, in order
const pages = computed(() => {
  const v = r.value
  if (!v) return []
  const list = ['inout']
  if (v.top.length || v.unsortedOut) list.push('where')
  if (v.payments) list.push('sorting')
  if (v.regular || v.biggest) list.push('places')
  if (v.biggest && v.payments >= 5) list.push('week')
  if (v.small.count >= 3) list.push('small')
  list.push('compare')
  return list
})
const current = computed(() => pages.value[page.value])
// Sorting: the share of payments with a category, as a ring
const sortedShare = computed(() => (r.value?.payments ? r.value.sorted / r.value.payments : 0))
const left = computed(() => (r.value ? r.value.payments - r.value.sorted : 0))
const RING = 2 * Math.PI * 52 // the ring's length (radius 52)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const sortingHead = computed(() => {
  const v = r.value
  if (v.byYou.count) return `You sorted ${plural(v.byYou.count, 'payment', 'payments')} yourself.`
  if (!left.value) return 'Every payment already has a category.'
  return `${plural(left.value, 'payment still needs', 'payments still need')} a category.`
})
const sortingText = computed(() => {
  const v = r.value
  const parts = []
  if (v.byYou.into) parts.push(`Most of them went into ${v.byYou.into.name} (${v.byYou.into.count}).`)
  parts.push(left.value ? `${plural(left.value, 'payment still needs', 'payments still need')} one.` : 'Everything has a category. Nice work!')
  return parts.join(' ')
})
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const weekMax = computed(() => Math.max(1, ...(r.value?.weekdays ?? [])))
const weekTotal = computed(() => (r.value?.weekdays ?? []).reduce((s, n) => s + n, 0))
const title = computed(() => (r.value ? `${rangeLabel(r.value.from, r.value.month)}${r.value.soFar ? ' so far' : ''}${props.accountName ? `, ${props.accountName}` : ''}` : ''))
const period = computed(() => (r.value ? periodName(r.value.from, r.value.month) : ''))
const several = computed(() => r.value?.months > 1)
const empty = computed(() => r.value && !r.value.payments && !r.value.summary.moved)
const headline = computed(() => {
  const { change } = r.value.summary
  if (empty.value) return several.value ? 'There were no payments in these months.' : 'There were no payments this month.'
  if (Math.round(change) === 0) return 'Exactly as much came in as went out.'
  const sofar = r.value.soFar ? ' so far' : ''
  return change > 0 ? `${kr(change)} more came in than went out${sofar}.` : `${kr(change)} more went out than came in${sofar}.`
})
const kicker = computed(() => `${r.value.soFar ? 'So far, a' : 'A'} ${r.value.mood === 'calm' ? 'calm' : 'busy'} ${several.value ? 'time' : 'month'}`)
const topShare = computed(() => Math.round(r.value.top.reduce((s, t) => s + t.share, 0) * 100))
const compareText = computed(() => {
  const c = r.value.compare
  if (!c) return 'We have no payments from before this, so there is nothing to compare it with yet.'
  const before = periodName(c.from, c.month)
  if (r.value.soFar) {
    // The months before, up to the same day of their last month
    if (Math.round(c.diff) === 0) return `So far you have spent the same as in ${before}, up to the same day.`
    return `So far you have spent ${kr(c.diff)} ${c.diff > 0 ? 'more' : 'less'} than in ${before}, up to the same day.`
  }
  if (Math.round(c.diff) === 0) return `You spent the same as in ${before}.`
  return `You spent ${kr(c.diff)} ${c.diff > 0 ? 'more' : 'less'} than in ${before}.`
})
const biggestText = computed(() => {
  const b = r.value.compare?.biggest
  if (!b) return ''
  return `The biggest change was ${b.name}: ${kr(b.diff)} ${b.diff > 0 ? 'more' : 'less'}.`
})
</script>

<template>
  <Teleport to="body">
    <div v-if="review" class="story-scrim" @click.self="$emit('close')">
      <div ref="dialog" class="story" role="dialog" aria-modal="true" aria-labelledby="story-title" tabindex="-1" @keydown="onKey">
        <WarpBackground :colors="MOOD_WARP[review.mood]" :seed="3" :scale="0.7" :octaves="4" :swirl="0.45" :contrast="1.2" :speed="review.mood === 'calm' ? 0.2 : 0.45" />
        <div class="story-bars" aria-hidden="true">
          <span v-for="(p, i) in pages" :key="p" :class="{ on: i <= page }"></span>
        </div>
        <div class="story-top">
          <strong id="story-title">{{ title }}</strong>
          <button type="button" class="story-close" aria-label="Close" @click="$emit('close')"><AppIcon name="close" /></button>
        </div>
        <button type="button" class="story-tap prev" aria-label="Previous page" :disabled="page === 0" @click="step(-1)"></button>
        <button type="button" class="story-tap next" aria-label="Next page" :disabled="page === pages.length - 1" @click="step(1)"></button>

        <Transition name="story-page" mode="out-in">
          <div v-if="current === 'inout'" key="inout" class="story-body" aria-live="polite">
            <p class="story-kicker">{{ empty ? period : kicker }}</p>
            <p class="story-head">{{ headline }}</p>
            <div v-if="!empty" class="story-tiles">
              <div><small>Money in</small><b>{{ kr(review.summary.moneyIn) }}</b></div>
              <div><small>Money out</small><b>{{ kr(review.summary.moneyOut) }}</b></div>
              <div v-if="Math.round(review.summary.moved)" class="wide"><small>Moved between this and your other accounts</small><b>{{ signed(review.summary.moved) }}</b></div>
            </div>
            <p class="story-hint">Tap the right side to go on</p>
          </div>
          <div v-else-if="current === 'where'" key="where" class="story-body" aria-live="polite">
            <p class="story-kicker">Where the money went</p>
            <template v-if="review.top.length">
              <p class="story-head small">{{ review.top.length === 1 ? `${topShare}% went to ${review.top[0].name}.` : `${topShare}% went to ${review.top.length === 2 ? 'two' : 'three'} categories.` }}</p>
              <ol class="story-top3">
                <li v-for="t in review.top" :key="t.name">
                  <span class="row"><span>{{ t.name }}</span><b>{{ kr(t.value) }}</b></span>
                  <span class="bar"><i :style="{ width: `${Math.max(3, Math.round(t.share * 100))}%` }"></i></span>
                </li>
              </ol>
            </template>
            <p v-else-if="review.unsortedOut" class="story-head small">None of it has a category yet.</p>
            <p v-else class="story-head small">Nothing went out {{ several ? 'in these months' : 'this month' }}.</p>
            <p v-if="review.unsortedOut" class="story-text">{{ kr(review.unsortedOut) }} has no category yet, so it is not counted here. Sorting those payments fills this in.</p>
          </div>
          <div v-else-if="current === 'sorting'" key="sorting" class="story-body" aria-live="polite">
            <p class="story-kicker">Your sorting</p>
            <p class="story-head small">{{ sortingHead }}</p>
            <div class="story-ring-row">
              <svg class="story-ring" viewBox="0 0 120 120" role="img" :aria-label="`${Math.round(sortedShare * 100)}% of payments have a category`">
                <circle cx="60" cy="60" r="52" class="track" />
                <circle cx="60" cy="60" r="52" class="fill" :stroke-dasharray="`${RING * sortedShare} ${RING}`" transform="rotate(-90 60 60)" />
                <text x="60" y="58" text-anchor="middle" class="pct">{{ Math.round(sortedShare * 100) }}%</text>
                <text x="60" y="76" text-anchor="middle" class="sub">sorted</text>
              </svg>
              <p class="story-text">{{ sortingText }}</p>
            </div>
            <button v-if="left" type="button" class="story-cta ghost" @click="$emit('sort', review.from, review.month)">Sort the rest</button>
          </div>
          <div v-else-if="current === 'places'" key="places" class="story-body" aria-live="polite">
            <p class="story-kicker">{{ review.regular ? 'Your regular' : 'The big one' }}</p>
            <template v-if="review.regular">
              <p class="story-head small">You paid {{ review.regular.name }} {{ review.regular.count }} times.</p>
              <p class="story-text">That came to {{ kr(review.regular.value) }} in all.</p>
            </template>
            <div v-if="review.biggest" class="story-tiles">
              <div class="wide"><small>Your biggest single payment</small><b>{{ review.biggest.name }}</b><span class="story-sub">{{ kr(review.biggest.value) }} on {{ dayLabel(review.biggest.date) }}</span></div>
            </div>
          </div>
          <div v-else-if="current === 'week'" key="week" class="story-body" aria-live="polite">
            <p class="story-kicker">Your week</p>
            <p class="story-head small">You pay for things most often on {{ WEEKDAYS[review.busiest] }}s.</p>
            <p class="story-text">{{ review.weekdays[review.busiest] }} of your {{ weekTotal }} payments out were on a {{ WEEKDAYS[review.busiest] }}.</p>
            <div class="story-week" role="img" :aria-label="WEEKDAYS.map((d, i) => `${d}: ${review.weekdays[i]}`).join(', ')">
              <span v-for="(n, i) in review.weekdays" :key="i" :class="{ top: i === review.busiest }">
                <i :style="{ height: `${Math.max(4, Math.round((n / weekMax) * 100))}%` }"></i>
                <small>{{ WEEKDAYS[i][0] }}</small>
              </span>
            </div>
          </div>
          <div v-else-if="current === 'small'" key="small" class="story-body" aria-live="polite">
            <p class="story-kicker">Small things add up</p>
            <p class="story-head small">{{ review.small.count }} payments under {{ review.small.under }} kr came to {{ kr(review.small.value) }}.</p>
            <p class="story-text">Each one is easy to forget. Together they are worth a look.</p>
          </div>
          <div v-else key="compare" class="story-body" aria-live="polite">
            <p class="story-kicker">{{ review.compare ? `Compared with ${periodName(review.compare.from, review.compare.month)}` : 'Looking back' }}</p>
            <p class="story-head small">{{ compareText }}</p>
            <p v-if="biggestText" class="story-text">{{ biggestText }}</p>
            <button type="button" class="story-cta" @click="$emit('show-months', review.from, review.month)">See the payments for {{ period }}</button>
          </div>
        </Transition>
      </div>
    </div>
  </Teleport>
</template>
