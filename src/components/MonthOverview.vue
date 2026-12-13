<script setup>
import { computed } from 'vue'
import { lastDay } from '../lib/finance.js'
import { colorName, colorVar } from '../lib/colors.js'
import { useColorMenu } from '../composables/useColorMenu.js'
import { kr, monthName, periodName, signed } from '../lib/format.js'
import { calcAccount, calcPeriod, calcValue } from '../lib/calcCard.js'
import { warpPalette } from '../lib/warp.js'
import WarpBackground from './WarpBackground.vue'

const props = defineProps({
  summary: { type: Object, required: true },
  soFar: { type: Number, default: null }, // day reached in a month that is still going
  previous: { type: Object, default: null },
  previousMonth: { type: String, default: null },
  month: { type: String, required: true }, // the last month shown
  from: { type: String, default: null }, // the first, when several months are shown
  account: { type: Object, required: true },
  unsorted: { type: Number, default: 0 }, // payments this month that need a category
  color: { type: String, default: null },
  showStats: { type: Boolean, default: true },
  canReview: { type: Boolean, default: false }, // finished months are shown: offer their review
})
const emit = defineEmits(['show-unsorted', 'set-color', 'rename', 'review'])
const openColorMenu = useColorMenu()
const chooseColor = (e) =>
  openColorMenu(e, {
    label: props.account.name,
    value: props.color,
    onPick: (c) => emit('set-color', c),
    rename: { value: props.account.name, original: props.account.bankName ?? props.account.name, onRename: (name) => emit('rename', name) },
  })
const isAll = computed(() => props.account.id === 'all')
const headline = computed(() => {
  const { change } = props.summary
  const where = isAll.value ? 'your accounts' : 'this account'
  const month = periodName(props.from ?? props.month, props.month)
  const { moneyIn, moneyOut, moved } = props.summary
  if (!moneyIn && !moneyOut && !moved) return props.soFar ? `No payments yet in ${month}.` : `No payments in ${month}.`
  if (props.soFar) {
    return change >= 0
      ? `So far in ${month}, ${kr(change)} more has gone into ${where} than out.`
      : `So far in ${month}, ${kr(change)} more has gone out of ${where} than in.`
  }
  return change >= 0
    ? `${kr(change)} more went into ${where} than out in ${month}.`
    : `${kr(change)} more went out of ${where} than in during ${month}.`
})
const comparison = computed(() => {
  if (!props.previous) return ''
  const diff = props.summary.moneyOut - props.previous.moneyOut
  const moreOrLess = diff > 0 ? 'more' : 'less'
  if (Math.round(diff) === 0) return props.soFar ? ' So far you have spent the same as last month by now.' : ` You spent the same as in ${monthName(props.previousMonth)}.`
  const previous = monthName(props.previousMonth)
  if (!props.soFar) return ` You spent ${kr(diff)} ${moreOrLess} than in ${previous}.`
  // Same days of last month, so one day is never compared with a whole month.
  const day = lastDay(props.previousMonth, props.soFar)
  const when = day === 1 ? `on 1 ${previous}` : `in 1–${day} ${previous}`
  return ` So far you have spent ${kr(diff)} ${moreOrLess} than ${when}.`
})
const net = computed(() => props.summary.inMinusOut)
const calcName = (what) => `${what}, ${calcPeriod(props.from ?? props.month, props.month, props.account)}`
// The card behind the balance moves in the account's colour (see WarpBackground.vue).
const palette = computed(() => warpPalette(props.color))
const seed = computed(() => [...props.account.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 10)
const balance = computed(() => (props.account.balance < 0 ? `−${kr(props.account.balance)}` : kr(props.account.balance)))
</script>

<template>
  <div class="balance hero" v-bind="calcAccount(account.id)">
    <WarpBackground :colors="palette" :seed="seed" :scale="0.9" :octaves="4" :swirl="0.35" :contrast="1.2" :speed="0.25" />
    <div class="blabel">
      <button v-if="!isAll" type="button" class="swatchbtn" :aria-label="`Colour for ${account.name}: ${colorName(color)}`" title="Rename or choose a colour (or right-click the account)" @click="chooseColor" @contextmenu="chooseColor">
        <i class="dot" :class="{ none: !color }" :style="{ background: colorVar(color) }"></i>
      </button>
      <span class="blabel-text">
        <small>{{ isAll ? 'All accounts together' : account.name }}, balance today</small>
        <small v-if="!isAll && account.number" class="acctno">{{ account.number }}</small>
      </span>
      <slot name="months" />
    </div>
    <h1 :class="{ short: account.balance < 0 }" :data-calc-acct="account.id">{{ balance }}</h1>
    <p>{{ headline }}{{ comparison }}</p>
    <div v-if="canReview" class="hero-actions">
      <button type="button" class="glass" @click="$emit('review')">How {{ periodName(from ?? month, month) }} went</button>
    </div>
  </div>
  <dl v-if="showStats" class="stats" :aria-label="`${monthName(month)} in numbers`">
    <div title="From outside your accounts" v-bind="calcValue(calcName('Money in'), summary.moneyIn, 'in')"><dt>Money in</dt><dd class="in">{{ kr(summary.moneyIn) }}</dd></div>
    <div title="Spending and bills" v-bind="calcValue(calcName('Money out'), summary.moneyOut, 'out')"><dt>Money out</dt><dd>{{ kr(summary.moneyOut) }}</dd></div>
    <div v-bind="calcValue(calcName('In minus out'), net)" :title="net > 0 ? 'More came in than went out' : net < 0 ? 'More went out than came in' : 'These are even'">
      <dt>In minus out</dt><dd :class="{ in: net >= 0 }">{{ signed(net) }}</dd>
    </div>
    <div :title="isAll ? 'Moving money between your own accounts is not income or spending' : 'Not income or spending'">
      <dt>Between your accounts</dt><dd>{{ isAll ? 'Not counted' : signed(summary.moved) }}</dd>
    </div>
    <div v-if="unsorted" class="todo" title="Pick a category and payments with the same name follow">
      <dt>Need a category</dt>
      <dd><button class="link" @click="$emit('show-unsorted')">{{ unsorted }} {{ unsorted === 1 ? 'payment' : 'payments' }} · Show</button></dd>
    </div>
  </dl>
</template>
