<script setup>
import { computed, nextTick, onMounted, onUnmounted, provide, ref, shallowRef, watch } from 'vue'
import { AnimatePresence, MotionConfig, motion } from 'motion-v'
import AppHeader from './components/AppHeader.vue'
import AppToast from './components/AppToast.vue'
import CalculatorDrawer from './components/CalculatorDrawer.vue'
import FeedbackLayer from './components/FeedbackLayer.vue'
import MonthNav from './components/MonthNav.vue'
import CategorySidebar from './components/CategorySidebar.vue'
import ColorMenu from './components/ColorMenu.vue'
import ComingUp from './components/ComingUp.vue'
import LatestMovements from './components/LatestMovements.vue'
import MonthOverview from './components/MonthOverview.vue'
import AccountCards from './components/AccountCards.vue'
import BillsView from './components/BillsView.vue'
import SubscriptionsView from './components/SubscriptionsView.vue'
import { subscriptionCategories } from './lib/subscriptions.js'
import MonthStory from './components/MonthStory.vue'
import ReviewBanner from './components/ReviewBanner.vue'
import SavingsGoal from './components/SavingsGoal.vue'
import PaymentList from './components/PaymentList.vue'
import PaymentSheet from './components/PaymentSheet.vue'
import SavedView from './components/SavedView.vue'
import SortSuggestions from './components/SortSuggestions.vue'
import StatsView from './components/StatsView.vue'
import BudgetView from './components/BudgetView.vue'
import { provideColorMenu } from './composables/useColorMenu.js'
import { providePaymentMenu } from './composables/usePaymentMenu.js'
import { useChoicesSync } from './composables/useChoicesSync.js'
import { useLedger } from './composables/useLedger.js'
import { glide } from './lib/glide.js'
import { viewStep } from './lib/views.js'
import { useToast } from './composables/useToast.js'
import { UNSORTED } from './lib/finance.js'
import { createRefs } from './lib/calculator.js'
import { markFor, matchMarks, newSince, nextVisits, reviewAtLogin, withoutMark } from './lib/movements.js'
import { useAppSettings } from './composables/useAppSettings.js'
import { localToday, monthName } from './lib/format.js'
import { calcPeriod } from './lib/calcCard.js'
import { goalOutlook, monthReview, savingPace } from './lib/review.js'
import { LOGO_DEV_KEY } from './lib/logoDev.js'

const props = defineProps({
  data: { type: Object, required: true },
  source: { type: String, required: true }, // 'demo' or 'live'
  bank: { type: Object, default: null },
  fetchedAt: { type: String, default: null },
  updating: { type: Boolean, default: false }, // asking the bank for new payments, behind what you see
  updateProblem: { type: String, default: null }, // why that didn't work
  currencies: { type: Array, default: () => [] },
  auth: { type: String, default: null }, // 'ok' when signed in to the deployed app
  user: { type: String, default: '1' }, // who is signed in; each has their own choices
  profile: { type: Object, default: null }, // { email, name, pictureUrl } from the sign-in service
})
defineEmits(['connect', 'sign-out', 'settings', 'retry-update'])

const updated = computed(() =>
  props.fetchedAt
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(props.fetchedAt))
    : '',
)

// Storage keys keep the old name (lebank) so saved choices survive the rename. Each
// signed-in person has their own (the first keeps the original key).
const storageKey = props.source === 'demo' ? 'lebank-vue-v1' : props.user === '1' ? 'lebank-live-v1' : `lebank-live-u${props.user}-v1`
const hadLocalChoices = (() => {
  try {
    return localStorage.getItem(storageKey) !== null
  } catch {
    return false
  }
})()
const ledger = useLedger(props.data, storageKey)
// Your real choices are also kept on the server, so your other devices see them.
if (props.source === 'live') useChoicesSync(ledger.choices, { hadLocal: hadLocalChoices, onRemote: ledger.refreshCategories })
const {
  view, months, accounts, account, accountName, asOf,
  summary, soFar, previousMonth, previousSummary, unsorted, categoryRows, groups, comingUp, outlook,
} = ledger
const { toast, show, dismiss } = useToast()

// Switching pages slides the way the tabs sit: going to a tab on the right, the old page
// leaves to the left and the new one comes in from the right (and the other way round).
// The step is set synchronously so it's ready before the pages swap; the leaving page reads
// it through AnimatePresence's custom. Off when your system asks for less motion
// (MotionConfig reducedMotion="user").
const pageStep = ref(0)
watch(() => view.mode, (to, from) => { pageStep.value = viewStep(from, to) }, { flush: 'sync' })
const page = {
  variants: {
    enter: (step) => ({ opacity: 0, x: step * 32, y: step ? 0 : 8 }),
    center: { opacity: 1, x: 0, y: 0, transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] } },
    leave: (step) => ({ opacity: 0, x: step * -32, y: step ? 0 : -4, transition: { duration: 0.14, ease: 'easeIn' } }),
  },
  initial: 'enter',
  animate: 'center',
  exit: 'leave',
}

// Your visits, for "What's happened since your last visit" (kept in this browser).
function recordVisit(transactions) {
  const key = `${storageKey}-visits`
  let saved = null
  try { saved = JSON.parse(localStorage.getItem(key)) } catch { /* blocked or damaged: start fresh */ }
  // Only payments up to today: the bank also lists ones planned for later.
  const today = localToday()
  const visits = nextVisits(saved, new Date(), transactions.filter((t) => t.date <= today))
  try { localStorage.setItem(key, JSON.stringify(visits)) } catch { /* works, just won't remember */ }
  return visits
}
const visits = recordVisit(props.data.transactions)
const latestIds = ref([]) // the payments on the front page, in order, for J and K

// The payments you hadn't seen at your last login (null on your first). Days in your own
// time zone (a visit late in the evening is that day, not the next).
const today = localToday()
const visitDay = visits.previous ? localToday(new Date(visits.previous)) : null
// A ref, as newer data from the bank (in the background) can bring more new payments.
const isNew = shallowRef(newSince(visits, props.data.transactions, visitDay, today))

// Payments Latest keeps for review, and the ones you marked as seen (see reviewAtLogin).
const appSettings = useAppSettings()
const reviewKey = `${storageKey}-latest`
const review = (() => {
  let saved = null
  try { saved = JSON.parse(localStorage.getItem(reviewKey)) } catch { /* blocked or damaged: start fresh */ }
  const past = props.data.transactions.filter((t) => t.date <= today)
  const unsortedNow = (t) => !t.transferTo && ledger.paymentById(t.id)?.category === UNSORTED
  return reviewAtLogin(saved, { visit: visits.started, transactions: past, isNew: isNew.value, unsorted: unsortedNow, keep: appSettings.keepUnsorted })
})()
const reviewed = ref(review.stored)
const keptIds = review.keptIds
const seenIds = computed(() => matchMarks(reviewed.value.seen, ledger.allPayments.value))
watch(reviewed, (value) => {
  try { localStorage.setItem(reviewKey, JSON.stringify(value)) } catch { /* works, just won't remember */ }
}, { immediate: true, deep: true })
// Switching the setting on keeps this visit's new payments that need a category too.
// Switching it off forgets them at your next login (reviewAtLogin), like everything else.
watch(() => appSettings.keepUnsorted, (keep) => keep && keepNewUnsorted())
function keepNewUnsorted() {
  const past = ledger.allPayments.value.filter((t) => t.date <= today)
  const already = matchMarks(reviewed.value.kept, past)
  const seen = seenIds.value
  const add = past.filter((t) => !t.transferTo && t.category === UNSORTED && isNew.value?.(t) && !seen.has(t.id) && !already.has(t.id))
  if (add.length) reviewed.value = { ...reviewed.value, kept: [...reviewed.value.kept, ...add.map(markFor)] }
}
// Newer data from the bank (fetched in the background, see App.vue): taken in place, so
// the page stays as it is and the rows already shown glide to make room for new ones.
// It counts as this visit, so the new payments are "since your last login" too.
watch(() => props.data, (next) => {
  const visits = recordVisit(next.transactions)
  glide(() => {
    ledger.replaceData(next)
    isNew.value = newSince(visits, next.transactions, visitDay, today)
    if (appSettings.keepUnsorted) keepNewUnsorted()
  })
})

// Marking a payment as seen takes it off "Since last login" (and out of the kept ones).
// Returns how it was, for Undo.
function dismissFromLatest(t) {
  const before = reviewed.value
  const all = ledger.allPayments.value
  if (matchMarks(before.seen, all).has(t.id)) return before
  reviewed.value = { ...before, kept: withoutMark(before.kept, all, t.id), seen: [...before.seen, markFor(t)] }
  return before
}
function markSeen(id) {
  const t = ledger.paymentById(id)
  if (!t) return
  const before = dismissFromLatest(t)
  show(`"${t.name}" marked as seen`, [{ label: 'Undo', run: () => (reviewed.value = before) }])
}

// Saved for later: it goes to the Saved page and off "Since last login"; elsewhere it
// stays, with a bookmark.
function saveForLater(id) {
  const t = ledger.paymentById(id)
  if (!t) return
  ledger.savePayment(id)
  const before = dismissFromLatest(t)
  show(`"${t.name}" saved for later`, [
    { label: 'Undo', run: () => { ledger.unsavePayment(id); reviewed.value = before } },
  ])
}
function unsave(id) {
  const t = ledger.paymentById(id)
  if (!t) return
  const mark = ledger.savedList.value.find((r) => r.payment?.id === id)?.mark
  ledger.unsavePayment(id)
  show(`"${t.name}" removed from saved`, mark ? [{ label: 'Undo', run: () => ledger.restoreSaved(mark) }] : [])
}
function forgetSaved(mark) {
  ledger.forgetSaved(mark)
  show(`"${mark.name}" removed from saved`, [{ label: 'Undo', run: () => ledger.restoreSaved(mark) }])
}
// Right-click any payment: save it (or take it out of saved), and its category's colour.
function openPaymentMenu(event, id) {
  const t = ledger.paymentById(id)
  if (!t) return
  const category = t.category
  const colors = !t.transferTo && category !== UNSORTED
  const action = ledger.isSaved(id)
    ? { label: 'Remove from saved', icon: 'unbookmark', run: () => unsave(id) }
    : { label: 'Save for later', icon: 'bookmark', run: () => saveForLater(id) }
  // The budget counts every payment, unless you leave one out (a one-off you don't want to plan for).
  const out = ledger.leftOutOfBudget(id)
  const budgetAction = {
    label: out ? 'Count in the budget again' : 'Leave out of the budget', icon: out ? 'undo' : 'stop',
    run: () => {
      const undo = ledger.leaveOutOfBudget(id, !out)
      show(out ? `"${t.name}" counts in your budget again` : `"${t.name}" is left out of your budget`, [{ label: 'Undo', run: undo }])
    },
  }
  colorMenu.open(event, {
    label: colors ? `Colour for ${category}` : t.name,
    value: colors ? ledger.categoryColor(category) : null,
    onPick: colors ? (c) => ledger.setCategoryColor(category, c) : null,
    colors,
    actions: [action, budgetAction],
  })
}

// Bills (BillsView.vue): each change says what happened, with Undo.
function removeBill(b) {
  show(`"${b.name}" removed`, [{ label: 'Undo', run: ledger.removeBill(b.id) }])
}
function billPaid(b) {
  show(`"${b.name}" marked as paid`, [{ label: 'Undo', run: ledger.setBillPaid(b.id, today) }])
}
function billUnpaid(b) {
  show(`"${b.name}" is unpaid again`, [{ label: 'Undo', run: ledger.setBillPaid(b.id, null) }])
}
function notBillPayment(b) {
  show(`That payment no longer counts for "${b.name}"`, [{ label: 'Undo', run: ledger.notBillPayment(b.id, b.payment.id) }])
}
function notABill(b) {
  show(`"${b.name}" is no longer listed as a bill`, [{ label: 'Undo', run: ledger.notABill(b.id) }])
}
// From the real bill (or back to our guess, with null). Returns an error message or null.
function fixBill(b, input) {
  const { error, undo } = ledger.fixRegularBill(b.id, b.round, input)
  if (error) return error
  show(input ? `"${b.name}" updated from the bill` : `"${b.name}" uses our guess again`, [{ label: 'Undo', run: undo }])
  return null
}
function stopBill(b) {
  show(`"${b.name}" marked as stopped. It comes back if you pay it regularly again.`, [{ label: 'Undo', run: ledger.stopBill(b.id) }])
}
function unhideBill(h) {
  show(`"${h.name}" is back on your bills`, [{ label: 'Undo', run: ledger.unhideBill(h.key) }])
}
// Subscriptions (SubscriptionsView.vue): your yes or no, with Undo.
function markSubscription(s, answer) {
  const text = answer === 'yes' ? `"${s.name}" is now a subscription` : `"${s.name}" is no longer counted as a subscription`
  show(text, [{ label: 'Undo', run: ledger.markSubscription(s.key, answer) }])
}
const hasSubCategory = computed(() => subscriptionCategories(ledger.categories).length > 0)
// A payee's picture (PicturePicker.vue), with Undo.
function setPicture(name, value) {
  const undo = ledger.setPicture(name, value)
  if (!undo) return show('That picture could not be used. Try another one.')
  show(value ? `New picture for "${name}"` : `"${name}" uses our guess again`, [{ label: 'Undo', run: undo }])
}
function regularPaid(b) {
  show(`"${b.name}" marked as paid`, [{ label: 'Undo', run: ledger.regularPaid(b.id, b.round) }])
}

// The review (MonthStory.vue): a finished month, or several, for the account shown. Early
// in a month (the first 10 days) Latest offers last month's, until you open or hide it.
const storyRange = ref(null) // { from, month, soFar }
const story = computed(() =>
  storyRange.value
    ? monthReview(ledger.allPayments.value, { ...storyRange.value, account: view.account, categories: ledger.categories, sortedByYou: ledger.sortedByYou.value })
    : null,
)
const storyKey = `${storageKey}-review`
const lastMonth = months.at(-2)
const bannerSeen = ref((() => { try { return localStorage.getItem(storyKey) } catch { return null } })())
const showBanner = computed(() =>
  Boolean(lastMonth) && ledger.dataMonths.includes(lastMonth) && +today.slice(8, 10) <= 10 && bannerSeen.value !== lastMonth,
)
const bannerMood = computed(() => (showBanner.value ? monthReview(ledger.allPayments.value, { month: lastMonth, account: view.account }).mood : 'calm'))
function hideBanner() {
  bannerSeen.value = lastMonth
  try { localStorage.setItem(storyKey, lastMonth) } catch { /* works, just won't remember */ }
}
function openStory(from, month, soFar = null) {
  if (from === lastMonth && month === lastMonth) hideBanner()
  storyRange.value = { from, month, soFar }
}
// "Sort the rest": those months' payments that need a category. (No scrolling: coming from
// another page, the payment list isn't there yet.)
function sortStoryMonths(from, month) {
  showStoryMonths(from, month)
  view.categories = [UNSORTED]
  view.type = 'all'
}
function showStoryMonths(from, month) {
  storyRange.value = null
  view.mode = 'payments'
  ledger.setRange(from, month)
}

// Savings goals (SavingsGoal.vue): one per account, its balance is the progress. The pace
// is how much the account grew a month, on average, over the last three whole months.
const goal = computed(() => (account.value.id === 'all' ? null : ledger.goalFor(account.value.id)))
const goalState = computed(() => {
  if (!goal.value) return null
  const pace = savingPace(ledger.allPayments.value, account.value.id, asOf.value)
  return { pace, ...goalOutlook({ balance: account.value.balance, target: goal.value.target, pace, asOf: asOf.value }) }
})

// The Budget tab's years: from the first with payments to next year.
const budgetYears = computed(() => {
  const last = +asOf.value.slice(0, 4) + 1
  const first = Math.max(+(ledger.dataMonths[0] ?? asOf.value).slice(0, 4), last - 3)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
})

// The calculator drawer: every account and payment (all months) can go in a sum.
const calcOpen = ref(false)
const calcRefs = computed(() =>
  createRefs({ accounts: accounts.value, transactions: ledger.allPayments.value, asOf: asOf.value, accountName }),
)
// With notes on the app switched on (Settings → App settings), every right-click menu ends
// with "Add a note here" (FeedbackLayer.vue).
const notes = ref(null)
const colorMenu = provideColorMenu({
  extra: (x, y) => (props.source === 'live' && appSettings.notesOn ? [{ label: 'Add a note here', icon: 'comment', run: () => notes.value?.noteAt(x, y) }] : []),
})
// Every round payee picture asks this one (AppAvatar.vue): your choice, else a known logo.
// Shop logos from Logo.dev (src/lib/logoDev.js) when it is set up and not switched off.
provide('payee-picture', (name) => ledger.pictureFor(name, { lookup: Boolean(LOGO_DEV_KEY) && appSettings.shopLogos }))
providePaymentMenu({ open: (event, id) => openPaymentMenu(event, id), isSaved: (id) => ledger.isSaved(id) })

// The numbers row and "Coming up" are hidden for now. Set to true to bring them back.
const showExtras = false

// Category sidebar: always visible on wide screens, a drawer on narrow ones.
const sidebarOpen = ref(false)
// Latest, Bills and Saved have no months and no category sidebar.
const monthly = computed(() => view.mode === 'payments' || view.mode === 'stats')

// On wide screens the category sidebar moves with the page, the way the tabs sit: it leaves
// with the old page, and once that page is gone it takes or gives back its room (sideGone)
// and comes in with the new one. That way the main area never shifts while you can see it.
const sideAway = ref(!monthly.value) // faded out
const sideGone = ref(!monthly.value) // takes no room
const sideShift = ref(-24) // px: where it goes to, or comes in from
watch(monthly, (on) => {
  const step = pageStep.value || -1
  sideShift.value = (on ? step : -step) * 24
  if (!on) sideAway.value = true
}, { flush: 'sync' })
function pageSwapped() {
  sideGone.value = !monthly.value
  sideAway.value = !monthly.value
}
const narrow = window.matchMedia('(max-width: 860px)')
const closeSidebar = () => (sidebarOpen.value = false)
// ⌘← / ⌘→ (Ctrl on Windows and Linux) step to the previous or next month,
// except on the Latest page (it has no months) or while you type in a field or a panel or menu is open.
const onKey = (e) => {
  if (e.key === 'Escape') return closeSidebar()
  const arrow = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
  if (!arrow || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return
  if (!monthly.value || sheetOpen.value || colorMenu.state.open) return
  e.preventDefault() // also stops ⌘← going back a page in the browser
  ledger.stepMonth(arrow)
}
watch(sidebarOpen, (open) => (document.body.style.overflow = open ? 'hidden' : ''))
onMounted(() => {
  narrow.addEventListener('change', closeSidebar)
  document.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  narrow.removeEventListener('change', closeSidebar)
  document.removeEventListener('keydown', onKey)
})

const scrollToPayments = async () => {
  await nextTick()
  document.getElementById('payments').scrollIntoView({ block: 'start' })
}
// Shift-click adds the category to the filter (or takes it out) and leaves the sidebar open.
function selectCategory(name, add = false) {
  if (view.mode !== 'payments') return showCategory(name)
  ledger.filterCategory(name, add)
  if (sidebarOpen.value && !add) {
    closeSidebar()
    scrollToPayments()
  }
}
// From the statistics view: show that category's payments.
function showCategory(name) {
  view.mode = 'payments'
  if (name !== UNSORTED) view.direction = 'out'
  view.categories = [name]
  view.type = 'all'
  if (sidebarOpen.value) closeSidebar()
  scrollToPayments()
}
function showUnsorted() {
  view.mode = 'payments'
  view.categories = [UNSORTED]
  view.type = 'all'
  scrollToPayments()
}
// Payment details: the open payment, and stepping through the list as shown.
const openId = ref(null)
const openPayment = computed(() => (openId.value ? ledger.paymentById(openId.value) : null))
const shownPayments = computed(() =>
  view.mode === 'latest' ? latestIds.value.map(ledger.paymentById).filter(Boolean)
    : view.mode === 'saved' ? savedShown.value.map((r) => r.payment).filter(Boolean)
    : view.mode === 'bills' ? []
    : groups.value.flatMap((g) => g.items),
)
// The saved payments for the account shown (gone ones too, by the account they had).
const savedShown = computed(() =>
  ledger.savedList.value.filter((r) => account.value.id === 'all' || (r.payment?.account ?? r.mark.account) === account.value.id),
)
const openIndex = computed(() => shownPayments.value.findIndex((t) => t.id === openId.value))
function stepPayment(step) {
  const next = shownPayments.value[openIndex.value + step]
  if (next) openId.value = next.id
}
const sheetOpen = computed(() => Boolean(openPayment.value))
// Closing puts keyboard focus back on that payment in the list.
async function closePayment() {
  const id = openId.value
  openId.value = null
  await nextTick()
  ;[...document.querySelectorAll('[data-payment]')].find((el) => el.dataset.payment === id)?.focus()
}

function categorise(id, category) {
  const result = ledger.categorise(id, category)
  if (!result) return
  if (result.error) return show(result.error)
  const undo = { label: 'Undo', run: result.undo }
  if (result.count > 1) {
    show(`${result.count} "${result.name}" payments (all months) → ${category}`, [
      { label: 'Only this one', run: result.onlyThisOne },
      undo,
    ])
  } else show(`Moved to ${category}`, [undo])
}

// Sorting suggestions: apply some (with undo) or say no to one.
function applySuggestions(list) {
  const { count, undo } = ledger.applySuggestions(list)
  if (!count) return
  const message = list.length === 1
    ? `${count === 1 ? `"${list[0].name}"` : `${count} "${list[0].name}" payments`} → ${list[0].category}`
    : `Sorted ${count} payments`
  show(message, [{ label: 'Undo', run: undo }])
}
// The categories a suggestion can go in: those offered for its payments (not "Needs sorting").
const suggestionOptions = (g) => ledger.optionsFor(ledger.paymentById(g.ids[0])).filter((c) => c !== UNSORTED)
function dismissSuggestion(g) {
  const undo = ledger.dismissSuggestion(g.key)
  show(`We won't suggest ${g.category} for "${g.name}" again`, [{ label: 'Undo', run: undo }])
}

// Notes on the app: "Show" on a note goes to the page it was left on.
function goToNote(page) {
  openId.value = null
  if (page.mode) view.mode = page.mode
  if (page.mode === 'bills' && page.part) view.billsPart = page.part
  if (page.account && accounts.value.some((a) => a.id === page.account)) view.account = page.account
}

// For Settings → Bank connection ("Your cards"), which App.vue shows outside this component.
defineExpose({ accounts: computed(() => accounts.value.filter((a) => a.id !== 'all')), asOf, accountName, accountColor: ledger.accountColor, setCardDigits: ledger.setCardDigits })
</script>

<template>
  <AppHeader
    :accounts="accounts" :account="account" :month="view.month" :from="view.from" :months="months" :data-months="ledger.dataMonths" @set-range="ledger.setRange"
    :sidebar-open="sidebarOpen" :inert="sidebarOpen || sheetOpen" :account-color="ledger.accountColor" @set-account-color="ledger.setAccountColor" @rename-account="ledger.setAccountName" :mode="view.mode" @set-mode="view.mode = $event" :demo="source === 'demo'"
    :auth="auth" :profile="profile" @sign-out="$emit('sign-out')" @leave-demo="$emit('connect')" @settings="$emit('settings', $event)"
    :saved-count="ledger.savedList.value.length" :bills-late="ledger.billsLate.value"
    @pick="ledger.pickAccount" @step="ledger.stepMonth" @open-sidebar="sidebarOpen = true"
  />
  <div class="shell">
    <CategorySidebar
      :inert="sheetOpen || !monthly" :away="sideAway" :gone="sideGone" :style="{ '--side-x': `${sideShift}px` }"
      :open="sidebarOpen" :demo="source === 'demo'" :rows="categoryRows" :categories="ledger.categories"
      :direction="view.direction" :selected="view.categories"
      :total-amount="view.direction === 'out' ? summary.moneyOut : summary.moneyIn"
      :period="calcPeriod(view.from, view.month, account)" :add-category="ledger.addCategory" :category-color="ledger.categoryColor" :category-use="ledger.categoryUse" :rename-category="ledger.renameCategory" :show-for="ledger.showFor" @set-show="ledger.setShowFor"
      @remove="ledger.removeCategory"
      @select="selectCategory" @reorder="ledger.setCategoryOrder" @toggle-direction="ledger.toggleDirection"
      @drop-payment="categorise" @close="closeSidebar" @set-color="ledger.setCategoryColor"
    />
    <main :inert="sidebarOpen || sheetOpen">
      <MotionConfig reduced-motion="user">
      <AnimatePresence mode="wait" :initial="false" :custom="pageStep" :on-exit-complete="pageSwapped">
      <motion.div :key="view.mode" class="page" :class="{ roomy: monthly }" v-bind="page" :custom="pageStep">
      <div v-if="view.mode === 'latest'">
      <ReviewBanner
        v-if="showBanner" :title="`Your ${monthName(lastMonth)} in review`" text="What came in, what went out, and where it went." :mood="bannerMood" dismissible
        @open="openStory(lastMonth, lastMonth)" @dismiss="hideBanner"
      />
      <LatestMovements
        :transactions="ledger.allPayments.value" :account="account" :account-name="accountName" :as-of="asOf" :visits="visits" :saved-ids="ledger.savedIds.value" :is-new="isNew" :kept-ids="keptIds" :seen-ids="seenIds" :name="profile?.firstName || profile?.name"
        :account-color="ledger.accountColor" :category-color="ledger.categoryColor" :open-id="openId"
        @open="openId = $event" @show-unsorted="showUnsorted" @shown="latestIds = $event" @mark-seen="markSeen"
      />
      </div>
      <SavedView
        v-else-if="view.mode === 'saved'"
        :items="savedShown" :elsewhere="ledger.savedList.value.length - savedShown.length" :account="account" :account-name="accountName"
        :account-color="ledger.accountColor" :category-color="ledger.categoryColor" :note-for="ledger.noteFor" :open-id="openId"
        @open="openId = $event" @unsave="unsave" @forget="forgetSaved"
      />
      <div v-else-if="view.mode === 'bills'">
      <!-- Bills and Subscriptions share the tab: a switch picks which. -->
      <nav class="tabs bills-switch" aria-label="Show">
        <button v-for="[key, label] in [['bills', 'Bills'], ['subscriptions', 'Subscriptions']]" :key="key" type="button" :class="{ on: view.billsPart === key }" :aria-pressed="view.billsPart === key" @click="view.billsPart = key">{{ label }}</button>
      </nav>
      <SubscriptionsView
        v-if="view.billsPart === 'subscriptions'"
        :subs="ledger.subscriptions.value" :account="account" :account-name="accountName" :account-color="ledger.accountColor" :today="today" :has-category="hasSubCategory"
        @open="openId = $event" @mark="markSubscription"
      />
      <BillsView
        v-else
        :bills="ledger.bills.value" :account="account" :accounts="accounts" :account-name="accountName" :account-color="ledger.accountColor" :today="today"
        :save-bill="ledger.saveBill" :payment-by-id="ledger.paymentById" :fix-bill="fixBill" @open="openId = $event"
        @remove="removeBill" @paid="billPaid" @unpaid="billUnpaid" @not-payment="notBillPayment" @not-bill="notABill" @stop="stopBill" @unhide="unhideBill" :hidden="ledger.hiddenBills.value" @regular-paid="regularPaid"
      />
      </div>
      <StatsView
        v-else-if="view.mode === 'stats'"
        :stats="ledger.stats.value" :month="view.month" :from="view.from" :account="account" :so-far="soFar"
        :transactions="ledger.allPayments.value" :as-of="asOf"
        :category-color="ledger.categoryColor" @show-category="showCategory" @review="openStory(view.from, view.month, soFar)"
        :layout="ledger.statsLayout.value" @update:layout="ledger.setStatsLayout"
      ><template #months><MonthNav class="pagemonths" :from="view.from" :month="view.month" :months="months" :data-months="ledger.dataMonths" @set-range="ledger.setRange" @step="ledger.stepMonth" /></template></StatsView>
      <BudgetView
        v-else-if="view.mode === 'budget'"
        :table="ledger.budget.value" :budget="ledger.choices.budget" :year="view.budgetYear" :years="budgetYears" :account="account"
        :categories="ledger.categories" :show-for="ledger.choices.showFor" :category-color="ledger.categoryColor"
        @set="ledger.setBudget" @year="view.budgetYear = $event" @message="show"
      />
      <template v-else>
      <MonthOverview
        :summary="summary" :so-far="soFar" :previous="previousSummary" :previous-month="previousMonth"
        :month="view.month" :from="view.from" :account="account" :unsorted="unsorted.length" :color="ledger.accountColor(account.id)" :show-stats="showExtras"
        @show-unsorted="showUnsorted" @set-color="ledger.setAccountColor(account.id, $event)" @rename="ledger.setAccountName(account.id, $event)"
      ><template #months><MonthNav class="pagemonths" :from="view.from" :month="view.month" :months="months" :data-months="ledger.dataMonths" @set-range="ledger.setRange" @step="ledger.stepMonth" /></template></MonthOverview>
      <SavingsGoal
        v-if="account.id !== 'all'" :account="account" :goal="goal" :state="goalState" :color="ledger.accountColor(account.id)"
        @save="ledger.setGoal(account.id, $event)" @remove="ledger.removeGoal(account.id)"
      />
      <AccountCards v-if="account.id !== 'all'" :account="account" :as-of="asOf" />
      <ComingUp v-if="showExtras" :items="comingUp" :outlook="outlook" :as-of="asOf" :account="account" :account-name="accountName" />
      <SortSuggestions
        :suggestions="ledger.suggestions.value" :category-color="ledger.categoryColor" :options-for="suggestionOptions"
        @apply="applySuggestions" @dismiss="dismissSuggestion" @open="openId = $event"
      />
      <PaymentList
        :view="view" :account="account" :groups="groups" :options-for="ledger.optionsFor" :account-name="accountName"
        :account-color="ledger.accountColor" :category-color="ledger.categoryColor"
        :note-for="ledger.noteFor" :open-id="openId" @open="openId = $event"
        @categorise="categorise" @filter-type="ledger.filterType" @set-categories="ledger.setCategoryFilter" :filter-options="categoryRows.map((r) => r.name)"
        @set-category-color="ledger.setCategoryColor"
        @set-group="view.group = $event" @set-sort="view.sort = $event" @search="view.search = $event"
      />
      </template>
      </motion.div>
      </AnimatePresence>
      </MotionConfig>
      <footer class="appfoot">
        <span v-if="source === 'demo'">Made-up demo data, not your bank. <button type="button" class="link" @click="$emit('connect')">Connect your bank</button></span>
        <span v-else-if="updated">From {{ bank?.name ?? 'your bank' }}, updated {{ updated }}</span>
        <a href="/privacy.html">Privacy policy</a>
        <a href="/terms.html">Terms of service</a>
      </footer>
    </main>
  </div>
  <div v-if="sidebarOpen" id="scrim" @click="closeSidebar"></div>
  <PaymentSheet
    :payment="openPayment"
    :account="openPayment && accounts.find((a) => a.id === openPayment.account)"
    :account-name="accountName"
    :options="openPayment && !openPayment.transferTo ? ledger.optionsFor(openPayment) : []" :category-color="ledger.categoryColor"
    :note="openPayment ? ledger.noteFor(openPayment.id) : ''"
    :related="openPayment && ledger.samePayee(openPayment)"
    :has-prev="openIndex > 0" :has-next="openIndex >= 0 && openIndex < shownPayments.length - 1"
    @close="closePayment" @step="stepPayment" @open="openId = $event" @set-picture="setPicture"
    @categorise="categorise" @set-note="ledger.setNote"
    :saved="openPayment ? ledger.isSaved(openPayment.id) : false" @save="saveForLater" @unsave="unsave"
  />
  <ColorMenu
    :state="colorMenu.state" :custom="ledger.customColors"
    @pick="colorMenu.pick" @close="colorMenu.close" @act="colorMenu.act"
    @add-custom="ledger.addCustomColor" @remove-custom="ledger.removeCustomColor"
  />
  <CalculatorDrawer v-model:open="calcOpen" :refs="calcRefs" :storage-key="`${storageKey}-calc`" :inert="sidebarOpen || sheetOpen" @toast="show" />
  <MonthStory :review="story" :account-name="account.id === 'all' ? null : accountName(account.id)" @close="storyRange = null" @show-months="showStoryMonths" @sort="sortStoryMonths" />
  <FeedbackLayer v-if="source === 'live'" ref="notes" :view="view" :account-name="accountName" :storage-key="storageKey" @go="goToNote" @toast="show" />
  <AppToast :toast="toast" @dismiss="dismiss" />
  <div class="syncnote" role="status" aria-live="polite">
    <span v-if="updating" class="syncpill"><span class="syncspin" aria-hidden="true"></span>Checking your bank for new payments…</span>
    <span v-else-if="updateProblem" class="syncpill problem">
      Couldn't get new payments ({{ updateProblem.replace(/\.$/, '') }}). You're seeing them as of {{ updated }}.
      <button type="button" class="link" @click="$emit('retry-update')">Try again</button>
    </span>
  </div>
</template>
