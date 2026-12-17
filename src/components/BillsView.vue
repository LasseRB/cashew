<script setup>
// Bills: the ones you pay regularly (found in your payments) and the ones you add
// yourself, for example from your digital post (src/lib/bills.js). Late ones first.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { dayLabel, kr, signed } from '../lib/format.js'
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
  paymentById: { type: Function, required: true },
})
const emit = defineEmits(['open', 'remove', 'paid', 'unpaid', 'not-payment', 'not-bill', 'stop', 'unhide', 'regular-paid'])

const STATE = { late: 'Late', soon: 'Due soon', later: 'Due', scheduled: 'Scheduled', paid: 'Paid' }
const EVERY = { 1: 'Every month', 3: 'Every 3 months', 6: 'Every 6 months', 12: 'Every year' }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// A date, with its year when that isn't this year ("1 July 2027").
const dateLabel = (d) => (d.slice(0, 4) === props.today.slice(0, 4) ? dayLabel(d) : `${dayLabel(d)} ${d.slice(0, 4)}`)
function when(b) {
  if (b.status === 'late') return `Due ${dateLabel(b.due)}, ${plural(b.days, 'day')} ago`
  if (b.status === 'scheduled') return `The bank will pay it ${dateLabel(b.payment?.date ?? b.due)}`
  const left = -b.days
  if (b.kind === 'added' && left === 0) return 'Due today'
  if (b.kind === 'added' && left === 1) return 'Due tomorrow'
  return `Due ${dateLabel(b.due)}${b.kind === 'added' && left <= 7 ? `, in ${plural(left, 'day')}` : ''}`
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
// `short` is the label on the panel's footer buttons (the full one is their tooltip).
function actionsFor(b) {
  const list = []
  const add = (when, label, icon, run, short = label) => when && list.push({ label, icon, run, short })
  if (b.kind === 'regular') {
    add(b.status === 'late', 'I paid it', 'check', () => emit('regular-paid', b))
    add(true, b.fixed ? 'Change the amount and date' : 'Update from the bill', 'pencil', () => startFix(b), 'Update')
    add(true, 'See the last payment', 'list', () => emit('open', b.lastPaid.id))
    add(true, 'Stopped (cancelled or ended)', 'stop', () => emit('stop', b), 'Stopped')
    add(true, 'Not a bill', 'close', () => emit('not-bill', b))
    add(b.fixed, 'Use our guess', 'undo', () => props.fixBill(b, null))
  } else {
    add(b.status !== 'paid' && b.status !== 'scheduled', 'I paid it', 'check', () => emit('paid', b))
    add(Boolean(b.payment), 'See the payment', 'list', () => emit('open', b.payment.id))
    add(Boolean(b.payment), 'Not this payment', 'close', () => emit('not-payment', b), 'Wrong payment')
    add(b.status === 'paid' && !b.payment, 'Not paid after all', 'undo', () => emit('unpaid', b), 'Not paid')
    add(true, 'Change', 'pencil', () => startEdit(b))
    add(true, 'Remove', 'trash', () => emit('remove', b))
  }
  return list
}
const openMenu = (event, b) => menu(event, { label: b.name, colors: false, actions: actionsFor(b) })

// The bill's side panel: opened by clicking its ticket. It shows the bill, the payments it
// was found from (click one for its details) and the same actions as the ⋯ menu.
const openKey = ref(null) // "kind-id"
const keyOf = (b) => `${b.kind}-${b.id}`
const openBill = computed(() =>
  openKey.value ? [...props.bills.attention, ...props.bills.coming, ...props.bills.paid, ...props.bills.ahead].find((b) => keyOf(b) === openKey.value) ?? null : null,
)
const SHOWN = 12
const billPayments = computed(() => (openBill.value?.payments ?? []).map(props.paymentById).filter(Boolean))
// The footer's buttons: the first three actions, the rest behind ⋯. "See the payment" is
// the payment list itself, so it isn't repeated.
const sheetActions = computed(() => (openBill.value ? actionsFor(openBill.value).filter((a) => a.icon !== 'list') : []))
const footActions = computed(() => sheetActions.value.slice(0, 3))
const moreActions = computed(() => sheetActions.value.slice(3).map((a) => ({ ...a, run: () => runAction(a) })))
const openMore = (event) => menu(event, { label: openBill.value.name, colors: false, actions: moreActions.value })
const sheetClose = ref(null)
let returnTo = null
async function openSheet(b) {
  returnTo = document.activeElement
  openKey.value = keyOf(b)
  await nextTick()
  sheetClose.value?.focus()
}
function closeSheet() {
  openKey.value = null
  returnTo?.focus?.()
}
// A click anywhere on a ticket opens it, except on its buttons and fields.
function onTicketClick(e, b) {
  if (e.target.closest('button, a, input, select, textarea, form')) return
  openSheet(b)
}
// Changing it edits the ticket itself, so the panel closes first.
function runAction(a) {
  if (a.icon === 'pencil') openKey.value = null
  a.run()
}
function showPayment(id) {
  openKey.value = null
  emit('open', id)
}
// The bill went (removed, hidden): the panel goes with it.
watch(openBill, (b) => {
  if (!b && openKey.value) openKey.value = null
})
function onSheetKey(e) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  closeSheet()
}
watch(openKey, (key) => (document.body.style.overflow = key ? 'hidden' : ''))
onUnmounted(() => (document.body.style.overflow = ''))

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
      { key: 'coming', title: 'Coming up', hint: 'in the next 31 days', list: bills.coming },
      { key: 'paid', title: 'Paid recently', list: bills.paid },
      { key: 'ahead', title: 'Further ahead', hint: 'more than a month away', list: bills.ahead },
    ]" :key="part.key">
      <section v-if="part.list.length" class="bill-part" :class="part.key" :aria-label="part.title">
        <h2><AppIcon v-if="part.key === 'attention'" name="warning" />{{ part.title }} <small>{{ part.hint ? `${part.list.length} ${part.hint}` : part.list.length }}</small></h2>
        <div class="stubs">
          <article v-for="b in part.list" :key="`${b.kind}-${b.id}`" class="stub" :class="[b.status, { open: openKey === keyOf(b) }]" @contextmenu="openMenu($event, b)" @click="onTicketClick($event, b)">
            <div class="stub-main">
            <AppAvatar :name="b.name" brand />
            <span class="lwhat">
              <strong><button type="button" class="stub-name" :aria-label="`Details for ${b.name}`" @click="openSheet(b)">{{ b.name }}</button></strong>
              <small>
                <template v-if="b.status === 'paid'">Paid {{ dayLabel(b.paidOn) }}</template>
                <template v-else><span :class="{ todo: b.status === 'late' }">{{ when(b) }}</span></template>
                <template v-if="b.payment?.account ?? b.account">, <i v-if="accountColor(b.payment?.account ?? b.account)" class="dot" :style="{ background: colorVar(accountColor(b.payment?.account ?? b.account)) }"></i><AccountLabel :label="accountName(b.payment?.account ?? b.account)" /></template>
              </small>
              <small v-if="b.kind === 'regular' && b.fixed">
                Amount and date from the bill. {{ EVERY[b.every] }}, last paid {{ dayLabel(b.lastPaid.date) }}
              </small>
              <small v-else-if="b.kind === 'regular' && b.status === 'late'">
                Usually paid around the {{ day(b.lastPaid.date) }}. We haven't seen this one yet, so check that it went through.
                <template v-if="b.varies"> The amount and date may be different this time: find the bill in your digital post and choose "Update from the bill" in its ⋯ menu.</template>
              </small>
              <small v-else-if="b.kind === 'regular'">
                {{ EVERY[b.every] }}, last paid {{ dayLabel(b.lastPaid.date) }}<template v-if="b.varies">. Last time {{ money(b.lastPaid.amount) }}, the next one may differ</template>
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
            <small>{{ h.reason === 'stopped' ? `Stopped ${dayLabel(h.since)}. It comes back if you pay it regularly again.` : 'You said this is not a bill.' }}</small>
            <small><AccountLabel :label="accountName(h.account)" /></small>
          </span>
          <button type="button" @click="emit('unhide', h)">Show again</button>
        </div>
      </div>
    </details>
  </section>

  <Teleport to="body">
    <Transition name="fade"><div v-if="openBill" class="sheet-scrim" @click="closeSheet"></div></Transition>
    <Transition name="sheet">
      <!-- Not an <aside>: the app styles <aside> as the category drawer. -->
      <div v-if="openBill" class="sheet bill-sheet" role="dialog" aria-modal="true" aria-labelledby="bill-sheet-title" @keydown="onSheetKey">
        <header class="sheet-head">
          <AppAvatar :name="openBill.name" brand />
          <div class="sheet-titles">
            <h2 id="bill-sheet-title">{{ openBill.name }}</h2>
            <p>{{ openBill.kind === 'regular' ? `${EVERY[openBill.every]}, found in your payments` : 'Added by you' }}</p>
          </div>
          <button ref="sheetClose" type="button" class="sheet-close" aria-label="Close details" @click="closeSheet"><AppIcon name="close" /></button>
        </header>
        <div class="sheet-body">
          <div class="sheet-amount">{{ openBill.varies ? '≈ ' : '' }}{{ money(openBill.amount) }}</div>
          <p class="bill-sheet-state" :class="openBill.status">
            <span class="stub-state">{{ STATE[openBill.status] }}</span>
            {{ openBill.status === 'paid' ? `Paid ${dateLabel(openBill.paidOn)}` : when(openBill) }}
          </p>
          <p v-if="openBill.varies" class="help">Last time {{ money(openBill.lastPaid.amount) }}. The next one may differ: the real amount and date are on the bill.</p>

          <dl class="facts">
            <div v-if="openBill.payment?.account ?? openBill.account"><dt>Account</dt><dd><AccountLabel :label="accountName(openBill.payment?.account ?? openBill.account)" /></dd></div>
            <div v-if="openBill.kind === 'regular'"><dt>How often</dt><dd>{{ EVERY[openBill.every] }}</dd></div>
            <div v-if="openBill.kind === 'regular'"><dt>Last paid</dt><dd>{{ dateLabel(openBill.lastPaid.date) }}, {{ money(openBill.lastPaid.amount) }}</dd></div>
            <div v-if="openBill.fixed"><dt>From the bill</dt><dd>{{ money(openBill.amount) }}, pay by {{ dateLabel(openBill.due) }}</dd></div>
            <div v-if="openBill.note"><dt>Note</dt><dd>{{ openBill.note }}</dd></div>
          </dl>

          <section class="sheet-related" aria-labelledby="bill-sheet-payments">
            <h3 id="bill-sheet-payments">{{ openBill.kind === 'regular' ? 'Payments' : 'Payment' }}</h3>
            <p v-if="!billPayments.length">{{ openBill.status === 'paid' ? 'You marked it paid yourself.' : 'No payment for it yet. It counts as paid when one for the same amount shows up.' }}</p>
            <p v-else-if="openBill.kind === 'regular'">{{ plural(billPayments.length, 'payment') }} this bill was found from. Click one for its details.</p>
            <ul v-if="billPayments.length">
              <li v-for="t in billPayments.slice(0, SHOWN)" :key="t.id">
                <button type="button" @click="showPayment(t.id)">
                  <span>{{ dateLabel(t.date) }}<small>, <AccountLabel :label="accountName(t.account)" /><template v-if="t.name !== openBill.name">, {{ t.name }}</template></small></span>
                  <span class="num">{{ signed(t.amount) }}</span>
                </button>
              </li>
            </ul>
            <p v-if="billPayments.length > SHOWN" class="help">And {{ billPayments.length - SHOWN }} earlier.</p>
          </section>
        </div>
        <footer class="sheet-foot bill-sheet-foot">
          <button v-for="a in footActions" :key="a.label" type="button" :title="a.label" @click="runAction(a)"><AppIcon :name="a.icon" />{{ a.short }}</button>
          <button v-if="moreActions.length" type="button" class="bill-sheet-more" :aria-label="`More actions for ${openBill.name}`" title="More" @click="openMore"><AppIcon name="dots" /></button>
        </footer>
      </div>
    </Transition>
  </Teleport>
</template>
