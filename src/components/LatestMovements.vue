<script setup>
// The front page: what has happened since your last visit, day by day on a timeline.
// Moves between your own accounts on a day are gathered into one line.
import { computed, ref, watch } from 'vue'
import { dayLabel, dayName as nameOfDay, kr, localToday, signed } from '../lib/format.js'
import { calcPayment, calcValue } from '../lib/calcCard.js'
import { daysBefore, latestMovements } from '../lib/movements.js'
import { colorVar } from '../lib/colors.js'
import { TRANSFERS, UNSORTED } from '../lib/finance.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import PayMethod from './PayMethod.vue'
import { usePaymentMenu } from '../composables/usePaymentMenu.js'

const props = defineProps({
  transactions: { type: Array, required: true },
  account: { type: Object, required: true },
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
  categoryColor: { type: Function, required: true },
  asOf: { type: String, required: true }, // the newest day the data reaches
  visits: { type: Object, default: null }, // your visits (see nextVisits in lib/movements.js)
  isNew: { type: Function, default: null }, // which payments are new since your last login (null on your first)
  keptIds: { type: Set, default: () => new Set() }, // kept from earlier logins, as they still need a category
  seenIds: { type: Set, default: () => new Set() }, // marked as seen this visit
  savedIds: { type: Set, default: () => new Set() }, // saved for later: off "Since last login", a bookmark elsewhere
  name: { type: String, default: null }, // your first name (or whole name) from your sign-in profile
  openId: { type: String, default: null },
})
const emit = defineEmits(['open', 'show-unsorted', 'shown', 'mark-seen'])
const menu = usePaymentMenu() // right-click: save for later

// Days in your own time zone (a visit late in the evening is that day, not the next).
const today = localToday()
const visitDay = props.visits?.previous ? localToday(new Date(props.visits.previous)) : null
// Payments up to today: the bank also lists ones planned for later, which haven't happened.
const past = computed(() => props.transactions.filter((t) => t.date <= today))
// Since your last login: the payments that are new to you, and those kept from earlier
// logins that still need a category, less the ones you marked as seen.
const onVisit = computed(() =>
  props.isNew || props.keptIds.size
    ? (t) => (props.isNew?.(t) || props.keptIds.has(t.id)) && !props.seenIds.has(t.id) && !props.savedIds.has(t.id)
    : null,
)
const keptShown = computed(() => past.value.filter((t) => props.keptIds.has(t.id) && !props.seenIds.has(t.id) && !props.savedIds.has(t.id) && (props.account.id === 'all' || t.account === props.account.id) && !props.isNew?.(t)).length)

// Since your last login: the payments that are new to you, whatever day the bank gave
// them (banks often book a payment days later). On your first login there is nothing to
// compare with yet, so it is empty and says so.
const period = ref('visit')
const periods = [['visit', 'Since last login'], ['7', 'Last 7 days'], ['30', 'Last 30 days']]
const sinceFor = (p) => daysBefore(props.asOf, p === '30' ? 29 : 6)
const latest = computed(() =>
  period.value === 'visit' && onVisit.value
    ? latestMovements(past.value, { only: onVisit.value, account: props.account.id })
    : period.value === 'visit'
    ? latestMovements(past.value, { only: () => false, account: props.account.id })
    : latestMovements(past.value, { since: sinceFor(period.value), account: props.account.id }),
)
watch(() => latest.value.days, (days) => emit('shown', days.flatMap((d) => d.items.filter((i) => i.kind === 'payment').map((i) => i.payment.id))), { immediate: true })

const asDate = (iso) => new Date(`${iso}T12:00:00Z`)
const fmt = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options })
const dayName = (iso) => nameOfDay(iso, today)
// "Welcome back, Anne Marie" (or "Welcome, …" on your first login; no name: just the welcome).
// Your first name from account settings; with only a whole name, that, as we can't tell
// which part is the first name.
const greeting = computed(() => {
  const name = props.name?.trim()
  const welcome = props.visits?.previous ? 'Welcome back' : 'Welcome'
  return name ? `${welcome}, ${name}` : welcome
})
const sinceText = computed(() => {
  const long = (iso) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(asDate(iso))
  if (period.value === 'visit' && !onVisit.value) return 'Payments that are new to you since your last login show here.'
  if (period.value === 'visit') {
    const kept = keptShown.value
    const earlier = plural(kept, 'earlier payment that still needs', 'earlier payments that still need')
    if (!props.isNew) return `Payments that are new to you since your last login show here. Also here: ${earlier} a category.`
    const when = visitDay === today ? 'earlier today' : `on ${long(visitDay)}`
    if (!kept) return `You last logged in ${when}. These are the payments your bank has booked since.`
    if (latest.value.count === kept) return `You last logged in ${when}. Nothing new since, but ${plural(kept, 'earlier payment still needs', 'earlier payments still need')} a category.`
    return `You last logged in ${when}. These are the payments your bank has booked since, and ${earlier} a category.`
  }
  return `From ${long(latest.value.since)} to the newest payment your bank has given us.`
})
const isAll = computed(() => props.account.id === 'all')
const unsorted = computed(() =>
  latest.value.days.flatMap((d) => d.items).filter((i) => i.kind === 'payment' && i.payment.category === UNSORTED).length,
)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// "You moved 5.500 kr out of Everyday", or, on one account's page, "5.500 kr came in from Everyday".
function movedText(line) {
  const name = props.accountName(line.account)
  if (line.side === 'out') return isAll.value ? `You moved ${kr(line.amount)} out of ${name}` : `You moved ${kr(line.amount)} to your other accounts`
  return `${kr(line.amount)} came in from ${name}`
}
// Names for these numbers in the calculator: "Came in since last login, 3 December".
const calcName = (what) => {
  const when = { visit: 'since last login', 7: 'last 7 days', 30: 'last 30 days' }[period.value]
  return `${what} ${when}, ${dayLabel(today)}${isAll.value ? '' : `, ${props.account.name}`}`
}
const partText = (line, part) =>
  line.side === 'out' ? `${kr(part.amount)} to ${props.accountName(part.other)}` : null
</script>

<template>
  <section class="latest" aria-labelledby="latest-title">
    <div class="latest-head">
      <div>
        <h1 id="latest-title">{{ greeting }}</h1>
        <p class="help">{{ sinceText }}</p>
      </div>
      <nav class="tabs" aria-label="Period">
        <button v-for="[key, label] in periods" :key="key" :class="{ on: period === key }" :aria-pressed="period === key" @click="period = key">{{ label }}</button>
      </nav>
    </div>

    <dl class="stats latest-sums">
      <div title="From outside your accounts" v-bind="calcValue(calcName('Came in'), latest.moneyIn, 'in')"><dt>Came in</dt><dd class="in">{{ signed(latest.moneyIn) }}</dd></div>
      <div title="Spending and bills" v-bind="calcValue(calcName('Went out'), -latest.moneyOut, 'out')"><dt>Went out</dt><dd>{{ signed(-latest.moneyOut) }}</dd></div>
      <div title="Moving money between your own accounts is not income or spending" v-bind="calcValue(calcName('Between your accounts'), latest.moved)"><dt>Between your accounts</dt><dd>{{ kr(latest.moved) }}</dd></div>
      <div v-if="unsorted" class="todo" title="Pick a category and payments with the same name follow">
        <dt>Need a category</dt>
        <dd><button class="link" @click="$emit('show-unsorted')">{{ plural(unsorted, 'payment', 'payments') }} · Show</button></dd>
      </div>
    </dl>

    <div v-if="!latest.days.length" class="panel latest-empty">
      <template v-if="period === 'visit' && !onVisit">
        <strong>Your first login in this browser</strong>
        <p>There's nothing to compare with yet. From your next login, payments that are new to you show here.</p>
      </template>
      <template v-else>
        <strong>Nothing new {{ period === 'visit' ? 'since your last login' : 'in this period' }}</strong>
        <p>Your bank hasn't booked any payments{{ isAll ? '' : ` on ${account.name}` }} since then.</p>
      </template>
      <button v-if="period !== '30'" @click="period = period === 'visit' ? '7' : '30'">Show the {{ period === 'visit' ? 'last 7 days' : 'last 30 days' }}</button>
    </div>

    <ol v-else class="timeline">
      <li v-for="day in latest.days" :key="day.date" class="tl-day" :data-glide="`day-${day.date}`">
        <span class="tl-dot" :class="{ in: day.moneyIn > 0 }" aria-hidden="true"></span>
        <h2>
          {{ dayName(day.date) }}
          <small>
            <template v-if="day.moneyIn">{{ signed(day.moneyIn) }} in</template>
            <template v-if="day.moneyIn && day.moneyOut"> · </template>
            <template v-if="day.moneyOut">{{ kr(day.moneyOut) }} out</template>
          </small>
        </h2>
        <div class="panel tl-items">
          <template v-for="item in day.items" :key="item.kind === 'payment' ? item.payment.id : `${item.side}-${item.account}`">
            <div v-if="item.kind === 'payment'" class="lpay" :class="{ seeable: period === 'visit' }" :data-glide="item.payment.id">
            <button
              type="button" class="lrow" :class="{ selected: openId === item.payment.id }"
              :data-payment="item.payment.id" v-bind="calcPayment(item.payment.id)" :aria-label="`Details for ${item.payment.name}`" @click="emit('open', item.payment.id)" @contextmenu="menu.open($event, item.payment.id)"
            >
              <AppAvatar :name="item.payment.name" :color="categoryColor(item.payment.category)" brand />
              <span class="lwhat">
                <strong class="named"><span>{{ item.payment.name }}</span><AppIcon v-if="savedIds.has(item.payment.id)" name="bookmark" class="is-saved" /></strong>
                <small>
                  <i v-if="accountColor(item.payment.account)" class="dot" :style="{ background: colorVar(accountColor(item.payment.account)) }"></i><AccountLabel :label="accountName(item.payment.account)" />
                  · <span :class="{ todo: item.payment.category === UNSORTED }">{{ item.payment.category }}</span>
                  <template v-if="item.payment.method"> · <PayMethod :method="item.payment.method" /></template>
                </small>
              </span>
              <span class="amt" :class="{ in: item.payment.amount > 0 }">{{ signed(item.payment.amount) }}</span>
            </button>
            <button
              v-if="period === 'visit'" type="button" class="lseen" title="Mark as seen"
              :aria-label="`Mark ${item.payment.name} as seen`" @click="emit('mark-seen', item.payment.id)"
            ><AppIcon name="check" /></button>
            </div>
            <div v-else class="lrow moved" :title="TRANSFERS" :data-glide="`moved-${day.date}-${item.side}-${item.account}`" v-bind="calcValue(`${movedText(item)}, ${dayLabel(day.date)}`, item.amount)">
              <span class="ava moved" aria-hidden="true"><AppIcon name="moved" /></span>
              <span class="lwhat">
                <strong>{{ movedText(item) }}</strong>
                <small v-if="item.side === 'out'">
                  <template v-for="(part, k) in item.parts" :key="part.id"><template v-if="k">, </template><button type="button" class="link" :data-payment="part.id" @click="emit('open', part.id)">{{ partText(item, part) }}</button></template>
                </small>
                <small v-else>Your own money, not income</small>
              </span>
              <span class="amt dim">{{ kr(item.amount) }}</span>
            </div>
          </template>
        </div>
      </li>
    </ol>
  </section>
</template>
