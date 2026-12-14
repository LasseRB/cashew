<script setup>
// Bills: the ones you pay regularly (found in your payments) and the ones you add
// yourself, for example from your digital post (src/lib/bills.js). Late ones first.
import { computed, nextTick, ref } from 'vue'
import { dayLabel, kr } from '../lib/format.js'
import { colorVar } from '../lib/colors.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import { useColorMenu } from '../composables/useColorMenu.js'

const props = defineProps({
  bills: { type: Object, required: true }, // { attention, coming, ahead, paid, regular } (billsOverview)
  account: { type: Object, required: true },
  accounts: { type: Array, required: true }, // your accounts, for "Pay from"
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
  today: { type: String, required: true },
  saveBill: { type: Function, required: true }, // (fields, id?) → { error? }
  hidden: { type: Array, default: () => [] }, // [{ key, account, name, reason: 'not' | 'stopped', since }]
  fixBill: { type: Function, required: true }, // (regular bill, { amount, due } or null) → error message or null
})
const emit = defineEmits(['open', 'remove', 'paid', 'unpaid', 'not-payment', 'not-bill', 'stop', 'unhide', 'regular-paid'])

const STATE = { late: 'Late', soon: 'Due soon', later: 'Due', scheduled: 'Scheduled', paid: 'Paid' }
const EVERY = { 1: 'Every month', 3: 'Every 3 months', 6: 'Every 6 months', 12: 'Every year' }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// A date, with its year when that isn't this year ("1 July 2027").
const dateLabel = (d) => (d.slice(0, 4) === props.today.slice(0, 4) ? dayLabel(d) : `${dayLabel(d)} ${d.slice(0, 4)}`)
function when(b) {
  if (b.status === 'late') return `Due ${dateLabel(b.due)} · ${plural(b.days, 'day')} ago`
  if (b.status === 'scheduled') return `The bank will pay it ${dateLabel(b.payment?.date ?? b.due)}`
  const left = -b.days
  if (b.kind === 'added' && left === 0) return 'Due today'
  if (b.kind === 'added' && left === 1) return 'Due tomorrow'
  return `Due ${dateLabel(b.due)}${b.kind === 'added' && left <= 7 ? ` · in ${plural(left, 'day')}` : ''}`
}
const day = (d) => {
  const n = +d.slice(8, 10)
  return `${n}${[11, 12, 13].includes(n) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

// Adding or changing a bill
const editing = ref(null) // null, 'new' or a bill's id
const form = ref({})
const problem = ref('')
const nameInput = ref(null)
const choices = computed(() => props.accounts.filter((a) => a.id !== 'all'))
async function startAdd() {
  form.value = { name: '', amount: '', due: '', account: props.account.id === 'all' ? '' : props.account.id, note: '' }
  problem.value = ''
  editing.value = 'new'
  await nextTick()
  nameInput.value?.focus()
}
async function startEdit(b) {
  form.value = { name: b.name, amount: String(b.amount).replace('.', ','), due: b.due, account: b.account ?? '', note: b.note ?? '' }
  problem.value = ''
  editing.value = b.id
  await nextTick()
  nameInput.value?.focus()
}
function save() {
  const { error } = props.saveBill({ ...form.value }, editing.value === 'new' ? null : editing.value)
  if (error) return (problem.value = error)
  editing.value = null
}
// Each bill's actions, in the menu under its ⋯ button (the page's shared menu, ColorMenu.vue).
const menu = useColorMenu()
function actionsFor(b) {
  const list = []
  const add = (when, label, icon, run) => when && list.push({ label, icon, run })
  if (b.kind === 'regular') {
    add(b.status === 'late', 'I paid it', 'check', () => emit('regular-paid', b))
    add(true, b.fixed ? 'Change the amount and date' : 'Update from the bill', 'pencil', () => startFix(b))
    add(b.fixed, 'Use our guess', 'undo', () => props.fixBill(b, null))
    add(true, 'See the last payment', 'list', () => emit('open', b.lastPaid.id))
    add(true, 'Stopped (cancelled or ended)', 'stop', () => emit('stop', b))
    add(true, 'Not a bill', 'close', () => emit('not-bill', b))
  } else {
    add(b.status !== 'paid' && b.status !== 'scheduled', 'I paid it', 'check', () => emit('paid', b))
    add(Boolean(b.payment), 'See the payment', 'list', () => emit('open', b.payment.id))
    add(Boolean(b.payment), 'Not this payment', 'close', () => emit('not-payment', b))
    add(b.status === 'paid' && !b.payment, 'Not paid after all', 'undo', () => emit('unpaid', b))
    add(true, 'Change', 'pencil', () => startEdit(b))
    add(true, 'Remove', 'trash', () => emit('remove', b))
  }
  return list
}
const openMenu = (event, b) => menu(event, { label: b.name, colors: false, actions: actionsFor(b) })

// "Update from the bill": the real amount and pay-by date for a regular bill's round.
const fixing = ref(null) // the regular bill's id
const fixForm = ref({})
const fixProblem = ref('')
async function startFix(b) {
  fixForm.value = { amount: b.fixed ? String(b.amount).replace('.', ',') : '', due: b.fixed ? b.due : '' }
  fixProblem.value = ''
  fixing.value = b.id
  await nextTick()
  document.getElementById('fix-amount')?.focus()
}
function saveFix(b) {
  const error = props.fixBill(b, { ...fixForm.value })
  if (error) return (fixProblem.value = error)
  fixing.value = null
}

const empty = computed(() => !props.bills.attention.length && !props.bills.coming.length && !props.bills.ahead.length && !props.bills.paid.length)
const money = (v) => (Number.isInteger(v) ? kr(v) : `${v.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr`)
</script>

<template>
  <section class="latest bills" aria-labelledby="bills-title">
    <div class="latest-head">
      <div>
        <h1 id="bills-title">Bills</h1>
        <p class="help">
          Bills you pay regularly, found in your payments, and bills you add yourself, for example from your digital post.
          When a payment for one shows up, it counts as paid.
        </p>
      </div>
      <button v-if="!editing" type="button" class="primary" @click="startAdd"><AppIcon name="plus" />Add a bill</button>
    </div>

    <form v-if="editing" class="panel bill-form" @submit.prevent="save">
      <h2>{{ editing === 'new' ? 'Add a bill' : 'Change the bill' }}</h2>
      <p class="help">Copy what the bill says. We'll mark it paid when a payment for the same amount shows up.</p>
      <label for="bill-name">Who is it from?</label>
      <input id="bill-name" ref="nameInput" v-model="form.name" maxlength="80" placeholder="For example: Ørsted" autocomplete="off" />
      <div class="bill-pair">
        <div>
          <label for="bill-amount">Amount</label>
          <input id="bill-amount" v-model="form.amount" inputmode="decimal" placeholder="For example: 1250" />
        </div>
        <div>
          <label for="bill-due">Pay by</label>
          <input id="bill-due" v-model="form.due" type="date" />
        </div>
      </div>
      <label for="bill-account">Pay from <small>(optional)</small></label>
      <select id="bill-account" v-model="form.account">
        <option value="">I don't know yet</option>
        <option v-for="a in choices" :key="a.id" :value="a.id">{{ accountName(a.id) }}</option>
      </select>
      <label for="bill-note">Note <small>(optional)</small></label>
      <input id="bill-note" v-model="form.note" maxlength="500" placeholder="For example: the payment ID, +71 …" />
      <p v-if="problem" class="goal-problem" role="alert">{{ problem }}</p>
      <div class="goal-buttons">
        <button class="primary">{{ editing === 'new' ? 'Add bill' : 'Save' }}</button>
        <button type="button" @click="editing = null">Cancel</button>
      </div>
    </form>

    <template v-for="part in [
      { key: 'attention', title: 'Needs a look', list: bills.attention },
      { key: 'coming', title: 'Coming up', hint: 'next 31 days', list: bills.coming },
      { key: 'paid', title: 'Paid recently', list: bills.paid },
      { key: 'ahead', title: 'Further ahead', hint: 'more than a month away', list: bills.ahead },
    ]" :key="part.key">
      <section v-if="part.list.length" class="bill-part" :class="part.key" :aria-label="part.title">
        <h2><AppIcon v-if="part.key === 'attention'" name="warning" />{{ part.title }} <small>{{ part.list.length }}<template v-if="part.hint"> · {{ part.hint }}</template></small></h2>
        <div class="stubs">
          <article v-for="b in part.list" :key="`${b.kind}-${b.id}`" class="stub" :class="b.status" @contextmenu="openMenu($event, b)">
            <div class="stub-main">
            <AppAvatar :name="b.name" brand />
            <span class="lwhat">
              <strong>{{ b.name }}</strong>
              <small>
                <template v-if="b.status === 'paid'">Paid {{ dayLabel(b.paidOn) }}</template>
                <template v-else><span :class="{ todo: b.status === 'late' }">{{ when(b) }}</span></template>
                <template v-if="b.payment?.account ?? b.account"> · <i v-if="accountColor(b.payment?.account ?? b.account)" class="dot" :style="{ background: colorVar(accountColor(b.payment?.account ?? b.account)) }"></i><AccountLabel :label="accountName(b.payment?.account ?? b.account)" /></template>
              </small>
              <small v-if="b.kind === 'regular' && b.fixed">
                Amount and date from the bill. {{ EVERY[b.every] }} · last paid {{ dayLabel(b.lastPaid.date) }}
              </small>
              <small v-else-if="b.kind === 'regular' && b.status === 'late'">
                Usually paid around the {{ day(b.lastPaid.date) }}. We haven't seen this one yet, so check that it went through.
                <template v-if="b.varies"> The amount and date may be different this time: find the bill in your digital post and choose "Update from the bill" in its ⋯ menu.</template>
              </small>
              <small v-else-if="b.kind === 'regular'">
                {{ EVERY[b.every] }} · last paid {{ dayLabel(b.lastPaid.date) }}<template v-if="b.varies"> · last time {{ money(b.lastPaid.amount) }}, the next one may differ</template>
              </small>
              <small v-if="b.note" class="savednote"><AppIcon name="note" />{{ b.note }}</small>
              <small class="bill-acts">
                <span v-if="b.kind === 'regular'" class="badge plain">{{ b.fixed ? 'Updated from the bill' : 'Found in your payments' }}</span>
                <span v-else class="badge plain">Added by you</span>
              </small>
              <form v-if="fixing === b.id" class="bill-fix" @submit.prevent="saveFix(b)">
                <span class="help">Copy the amount and pay-by date from the bill. It counts as paid when a payment for that amount shows up.</span>
                <div class="bill-pair">
                  <div><label for="fix-amount">Amount</label><input id="fix-amount" v-model="fixForm.amount" inputmode="decimal" :placeholder="String(b.amount).replace('.', ',')" /></div>
                  <div><label for="fix-due">Pay by</label><input id="fix-due" v-model="fixForm.due" type="date" /></div>
                </div>
                <p v-if="fixProblem" class="goal-problem" role="alert">{{ fixProblem }}</p>
                <div class="goal-buttons"><button class="primary">Save</button><button type="button" @click="fixing = null">Cancel</button></div>
              </form>
            </span>
            <button type="button" class="stub-more" :aria-label="`Actions for ${b.name}`" title="Actions" aria-haspopup="menu" @click="openMenu($event, b)"><AppIcon name="dots" /></button>
            </div>
            <!-- The torn-off stub: the amount and where the bill stands. -->
            <div class="stub-tear">
              <span class="amt" :aria-label="b.varies ? `about ${money(b.amount)}` : null" :title="b.varies ? 'Last time\'s amount. The next one may differ.' : null">{{ b.varies ? '≈ ' : '' }}{{ money(b.amount) }}</span>
              <span class="stub-state">{{ STATE[b.status] }}</span>
            </div>
          </article>
        </div>
      </section>
    </template>

    <div v-if="empty && !editing" class="panel latest-empty">
      <strong>No bills{{ account.id === 'all' ? '' : ` on ${account.name}` }} yet</strong>
      <p>
        We look for payments that come back every month, every few months or every year. None were found,
        so add the bills you get, like the ones in your digital post.
      </p>
      <button type="button" class="primary" @click="startAdd"><AppIcon name="plus" />Add a bill</button>
    </div>
    <p v-else-if="bills.regular" class="help bill-foot">
      {{ plural(bills.regular, 'regular bill') }} found in your payments. Is one of them not a bill, like a shop
      you visit every month? Choose "Not a bill" in its ⋯ menu. Cancelled one? Choose "Stopped".
    </p>

    <details v-if="hidden.length" class="bill-hidden">
      <summary>Hidden bills <small>{{ hidden.length }}</small></summary>
      <div class="panel tl-items">
        <div v-for="h in hidden" :key="h.key" class="lrow">
          <AppAvatar :name="h.name" brand />
          <span class="lwhat">
            <strong>{{ h.name }}</strong>
            <small>{{ h.reason === 'stopped' ? `Stopped ${dayLabel(h.since)}. It comes back if you pay it regularly again.` : 'You said this is not a bill.' }} · <AccountLabel :label="accountName(h.account)" /></small>
          </span>
          <button type="button" @click="emit('unhide', h)">Show again</button>
        </div>
      </div>
    </details>
  </section>
</template>
