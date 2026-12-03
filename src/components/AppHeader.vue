<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import AccountSwitcher from './AccountSwitcher.vue'
import AppIcon from './AppIcon.vue'
import MonthNav from './MonthNav.vue'
import UserMenu from './UserMenu.vue'

defineProps({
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
})
defineEmits(['set-range', 'pick', 'step', 'open-sidebar', 'set-account-color', 'rename-account', 'set-mode', 'sign-out', 'leave-demo', 'settings'])

// The sidebar sits under the header, so publish the header's real height.
const header = ref(null)
const VIEWS = [
  { mode: 'latest', label: 'Latest', icon: 'clock' },
  { mode: 'payments', label: 'Payments', icon: 'list' },
  { mode: 'stats', label: 'Statistics', icon: 'chart' },
]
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
      <button v-if="mode !== 'latest'" id="sidetoggle" class="mobile" aria-controls="side" :aria-expanded="sidebarOpen" aria-label="Show categories" @click="$emit('open-sidebar')">
        <AppIcon name="sidebar" />
      </button>
      <strong class="brand">cashew</strong><span class="slash">/</span>
      <AccountSwitcher :accounts="accounts" :selected="account" :account-color="accountColor" @set-color="(id, c) => $emit('set-account-color', id, c)" @rename="(id, n) => $emit('rename-account', id, n)" @pick="$emit('pick', $event)" />
      <span v-if="demo" class="badge headbadge">Demo data, not your bank</span>
    </div>
    <nav class="tabs viewtabs" aria-label="View">
      <button :class="{ on: mode === 'latest' }" :aria-pressed="mode === 'latest'" @click="$emit('set-mode', 'latest')">Latest</button>
      <button :class="{ on: mode === 'payments' }" :aria-pressed="mode === 'payments'" @click="$emit('set-mode', 'payments')">Payments</button>
      <button :class="{ on: mode === 'stats' }" :aria-pressed="mode === 'stats'" @click="$emit('set-mode', 'stats')">Statistics</button>
    </nav>
    <!-- On small screens the same three views sit in a bar at the bottom instead. -->
    <nav class="bottomnav" aria-label="View">
      <button v-for="t in VIEWS" :key="t.mode" type="button" :class="{ on: mode === t.mode }" :aria-pressed="mode === t.mode" @click="$emit('set-mode', t.mode)">
        <AppIcon :name="t.icon" /><span>{{ t.label }}</span>
      </button>
    </nav>
    <div class="hside hright">
      <MonthNav v-if="mode !== 'latest'" class="headmonths" :from="from" :month="month" :months="months" :data-months="dataMonths" @set-range="(a, b) => $emit('set-range', a, b)" @step="$emit('step', $event)" />
      <UserMenu :profile="profile" :auth="auth" :demo="demo" @sign-out="$emit('sign-out')" @leave-demo="$emit('leave-demo')" @settings="$emit('settings', $event)" />
    </div>
  </header>
</template>
