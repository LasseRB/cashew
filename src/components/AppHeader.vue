<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AccountSwitcher from './AccountSwitcher.vue'
import AppIcon from './AppIcon.vue'
import MonthNav from './MonthNav.vue'
import UserMenu from './UserMenu.vue'

const props = defineProps({
  accounts: { type: Array, required: true },
  account: { type: Object, required: true },
  month: { type: String, required: true }, // the last month shown
  from: { type: String, required: true }, // the first month shown
  months: { type: Array, required: true },
  dataMonths: { type: Array, default: () => [] },
  sidebarOpen: Boolean,
  demo: Boolean,
  mode: { type: String, default: 'payments' },
  accountColor: { type: Function, required: true },
  auth: { type: String, default: null },
  profile: { type: Object, default: null },
  savedCount: { type: Number, default: 0 }, // payments saved for later, shown on the Saved tab
  billsLate: { type: Number, default: 0 }, // late bills, shown on the Bills tab
})
defineEmits(['set-range', 'pick', 'step', 'open-sidebar', 'set-account-color', 'rename-account', 'set-mode', 'sign-out', 'leave-demo', 'settings'])

// The sidebar sits under the header, so publish the header's real height.
const header = ref(null)
const VIEWS = [
  { mode: 'latest', label: 'Latest', icon: 'clock' },
  { mode: 'payments', label: 'Payments', icon: 'list' },
  { mode: 'stats', label: 'Statistics', icon: 'chart' },
  { mode: 'bills', label: 'Bills', icon: 'bill' },
  { mode: 'saved', label: 'Saved', icon: 'bookmark' },
]
// Latest, Bills and Saved have no months and no categories.
const monthly = computed(() => props.mode === 'payments' || props.mode === 'stats')
let observer
onMounted(() => {
  observer = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--top', `${header.value.offsetHeight}px`)
  })
  observer.observe(header.value)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <header ref="header">
    <div class="hside hleft">
      <button v-if="monthly" id="sidetoggle" class="mobile" aria-controls="side" :aria-expanded="sidebarOpen" aria-label="Show categories" @click="$emit('open-sidebar')">
        <AppIcon name="sidebar" />
      </button>
      <strong class="brand">cashew</strong><span class="slash">/</span>
      <AccountSwitcher :accounts="accounts" :selected="account" :account-color="accountColor" @set-color="(id, c) => $emit('set-account-color', id, c)" @rename="(id, n) => $emit('rename-account', id, n)" @pick="$emit('pick', $event)" />
      <span v-if="demo" class="badge headbadge">Demo data, not your bank</span>
    </div>
    <nav class="tabs viewtabs" aria-label="View">
      <button v-for="t in VIEWS" :key="t.mode" type="button" :class="{ on: mode === t.mode }" :aria-pressed="mode === t.mode" :aria-label="t.mode === 'saved' ? `Saved (${savedCount})` : t.mode === 'bills' && billsLate ? `Bills (${billsLate} late)` : null" :title="t.mode === 'saved' ? 'Saved for later' : null" @click="$emit('set-mode', t.mode)">
        <template v-if="t.mode === 'saved'"><AppIcon name="bookmark" class="tabicon" /><span class="tablabel">{{ t.label }}</span><span v-if="savedCount" class="tabcount">{{ savedCount }}</span></template>
        <template v-else-if="t.mode === 'bills'">{{ t.label }}<span v-if="billsLate" class="tabcount warn" :title="`${billsLate} late`">{{ billsLate }}</span></template>
        <template v-else>{{ t.label }}</template>
      </button>
    </nav>
    <!-- On small screens the same views sit in a bar at the bottom instead. -->
    <nav class="bottomnav" aria-label="View">
      <button v-for="t in VIEWS" :key="t.mode" type="button" :class="{ on: mode === t.mode }" :aria-pressed="mode === t.mode" :aria-label="t.mode === 'bills' && billsLate ? `Bills (${billsLate} late)` : null" @click="$emit('set-mode', t.mode)">
        <AppIcon :name="t.icon" /><span>{{ t.label }}</span><i v-if="t.mode === 'bills' && billsLate" class="navdot" aria-hidden="true"></i>
      </button>
    </nav>
    <div class="hside hright">
      <MonthNav v-if="monthly" class="headmonths" :from="from" :month="month" :months="months" :data-months="dataMonths" @set-range="(a, b) => $emit('set-range', a, b)" @step="$emit('step', $event)" />
      <UserMenu :profile="profile" :auth="auth" :demo="demo" @sign-out="$emit('sign-out')" @leave-demo="$emit('leave-demo')" @settings="$emit('settings', $event)" />
    </div>
  </header>
</template>
