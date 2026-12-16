<script setup>
// Subscriptions: the services you pay for again and again, grouped by kind, with what they
// cost a month (src/lib/subscriptions.js). Payments that look like one wait under "Maybe"
// for a yes or no; your other regular payments are folded away at the bottom.
import { dayLabel, kr } from '../lib/format.js'
import { colorVar } from '../lib/colors.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import { useColorMenu } from '../composables/useColorMenu.js'

const props = defineProps({
  subs: { type: Object, required: true }, // { groups, maybe, others, monthly, yearly, count } (subscriptionsOverview)
  account: { type: Object, required: true },
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
  today: { type: String, required: true },
  hasCategory: Boolean, // you have a subscriptions category
})
const emit = defineEmits(['open', 'mark'])

const EVERY = { 1: 'a month', 3: 'every 3 months', 6: 'every 6 months', 12: 'a year' }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const money = (v) => (Number.isInteger(v) ? kr(v) : `${v.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr`)
const dateLabel = (d) => (d.slice(0, 4) === props.today.slice(0, 4) ? dayLabel(d) : `${dayLabel(d)} ${d.slice(0, 4)}`)
// Why we think it is one, in plain words.
const why = (s) => (s.inCategory ? `In your ${s.category} category` : 'A service people often subscribe to')

const menu = useColorMenu()
function openMenu(event, s, sub) {
  const actions = [{ label: 'See the last payment', icon: 'list', run: () => emit('open', s.lastPaid.id) }]
  if (sub) actions.push({ label: 'Not a subscription', icon: 'close', run: () => emit('mark', s, 'no') })
  else actions.push({ label: 'This is a subscription', icon: 'check', run: () => emit('mark', s, 'yes') })
  menu(event, { label: s.name, colors: false, actions })
}
function onRowClick(e, s) {
  if (e.target.closest('button, a')) return
  emit('open', s.lastPaid.id)
}
</script>

<template>
  <section class="latest subs" aria-labelledby="subs-title">
    <div class="latest-head">
      <div>
        <h1 id="subs-title">Subscriptions</h1>
        <p class="help">
          Services you pay for again and again, like streaming, your phone and apps. Found in your payments{{ hasCategory ? ' and your subscriptions category' : '' }}.
        </p>
      </div>
    </div>

    <div class="panel subs-sum">
      <div>
        <span class="subs-count">{{ subs.count ? `${plural(subs.count, 'subscription')} found` : 'No subscriptions found yet' }}{{ account.id === 'all' ? '' : ` on ${account.name}` }}</span>
        <strong class="subs-total">{{ kr(Math.round(subs.monthly)) }}</strong>
        <span class="help">about a month, on average</span>
      </div>
      <dl v-if="subs.count" class="subs-year">
        <dt>A year</dt><dd>{{ kr(Math.round(subs.yearly)) }}</dd>
      </dl>
    </div>

    <section v-for="g in subs.groups" :key="g.kind" class="subs-group" :aria-label="g.label">
      <h2>{{ g.label }} <small>{{ g.items.length }} · {{ money(g.monthly) }} a month</small></h2>
      <div class="panel tl-items">
        <div v-for="s in g.items" :key="s.key" class="lrow subs-row" @click="onRowClick($event, s)" @contextmenu="openMenu($event, s, true)">
          <AppAvatar :name="s.name" brand />
          <span class="lwhat">
            <strong><button type="button" class="stub-name" :aria-label="`Last payment to ${s.name}`" @click="emit('open', s.lastPaid.id)">{{ s.name }}</button></strong>
            <small>
              Last paid {{ dateLabel(s.lastPaid.date) }}
              <template v-if="account.id === 'all'"> · <i v-if="accountColor(s.account)" class="dot" :style="{ background: colorVar(accountColor(s.account)) }"></i><AccountLabel :label="accountName(s.account)" /></template>
            </small>
            <small v-if="s.wasAmount" :class="{ todo: s.amount > s.wasAmount }">{{ s.amount > s.wasAmount ? 'Price went up' : 'Price went down' }} from {{ money(s.wasAmount) }}</small>
          </span>
          <span class="subs-amt">
            <span class="num">{{ money(s.amount) }}</span>
            <small>{{ EVERY[s.every] }}</small>
          </span>
          <button type="button" class="stub-more" :aria-label="`Actions for ${s.name}`" title="Actions" aria-haspopup="menu" @click="openMenu($event, s, true)"><AppIcon name="dots" /></button>
        </div>
      </div>
    </section>

    <section v-if="subs.maybe.length" class="subs-group maybe" aria-labelledby="subs-maybe">
      <h2 id="subs-maybe">Maybe subscriptions <small>{{ subs.maybe.length }}</small></h2>
      <p class="help">These come back often, but not quite like a subscription. Is it one?</p>
      <div class="panel tl-items">
        <div v-for="s in subs.maybe" :key="s.key" class="lrow subs-row" @click="onRowClick($event, s)">
          <AppAvatar :name="s.name" brand />
          <span class="lwhat">
            <strong>{{ s.name }}</strong>
            <small>{{ why(s) }} · last paid {{ dateLabel(s.lastPaid.date) }}<template v-if="account.id === 'all'"> · <AccountLabel :label="accountName(s.account)" /></template></small>
          </span>
          <span class="subs-amt">
            <span class="num">{{ money(s.amount) }}</span>
            <small>about {{ EVERY[s.every] }}</small>
          </span>
          <span class="subs-ask">
            <button type="button" @click="emit('mark', s, 'yes')"><AppIcon name="check" />Yes</button>
            <button type="button" @click="emit('mark', s, 'no')">No</button>
          </span>
        </div>
      </div>
    </section>

    <div v-if="!subs.count && !subs.maybe.length" class="panel latest-empty">
      <strong>No subscriptions{{ account.id === 'all' ? '' : ` on ${account.name}` }} yet</strong>
      <p>
        We look for payments to services like Netflix, Spotify or your phone company that come back every month or year<template v-if="hasCategory">, and for regular payments in your subscriptions category</template>.
        Is one missing? Find it under "Other regular payments" below and choose "This is a subscription".
      </p>
    </div>

    <details v-if="subs.others.length" class="bill-hidden subs-others">
      <summary>Other regular payments <small>{{ subs.others.length }}</small></summary>
      <p class="help">Rent, loans, insurance and the like: they come back regularly, but aren't subscriptions. Is one of them a subscription?</p>
      <div class="panel tl-items">
        <div v-for="s in subs.others" :key="s.key" class="lrow subs-row" @click="onRowClick($event, s)" @contextmenu="openMenu($event, s, false)">
          <AppAvatar :name="s.name" brand />
          <span class="lwhat">
            <strong>{{ s.name }}</strong>
            <small>Last paid {{ dateLabel(s.lastPaid.date) }}<template v-if="account.id === 'all'"> · <AccountLabel :label="accountName(s.account)" /></template></small>
          </span>
          <span class="subs-amt">
            <span class="num">{{ money(s.amount) }}</span>
            <small>{{ EVERY[s.every] }}</small>
          </span>
          <button type="button" @click="emit('mark', s, 'yes')">It's a subscription</button>
        </div>
      </div>
    </details>
  </section>
</template>
