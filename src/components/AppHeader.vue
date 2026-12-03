<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import AccountSwitcher from './AccountSwitcher.vue'
import AppIcon from './AppIcon.vue'
import MonthPicker from './MonthPicker.vue'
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
  calcOpen: Boolean,
  auth: { type: String, default: null },
  profile: { type: Object, default: null },
})
defineEmits(['set-range', 'pick', 'step', 'open-sidebar', 'set-account-color', 'rename-account', 'set-mode', 'toggle-calc', 'sign-out', 'leave-demo', 'settings'])

// The sidebar sits under the header, so publish the header's real height.
const header = ref(null)
// The shortcut for the month buttons' hints: ⌘ on a Mac, Ctrl elsewhere.
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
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
    <button v-if="mode !== 'latest'" id="sidetoggle" class="mobile" aria-controls="side" :aria-expanded="sidebarOpen" aria-label="Show categories" @click="$emit('open-sidebar')">
      <AppIcon name="sidebar" />
    </button>
    <strong>cashew</strong><span class="slash">/</span>
    <AccountSwitcher :accounts="accounts" :selected="account" :account-color="accountColor" @set-color="(id, c) => $emit('set-account-color', id, c)" @rename="(id, n) => $emit('rename-account', id, n)" @pick="$emit('pick', $event)" />
    <nav class="tabs viewtabs" aria-label="View">
      <button :class="{ on: mode === 'latest' }" :aria-pressed="mode === 'latest'" @click="$emit('set-mode', 'latest')">Latest</button>
      <button :class="{ on: mode === 'payments' }" :aria-pressed="mode === 'payments'" @click="$emit('set-mode', 'payments')">Payments</button>
      <button :class="{ on: mode === 'stats' }" :aria-pressed="mode === 'stats'" @click="$emit('set-mode', 'stats')">Statistics</button>
    </nav>
    <span v-if="demo" class="badge">Demo data, not your bank</span>
    <button type="button" class="calctoggle" :class="{ on: calcOpen }" aria-controls="calc" :aria-expanded="calcOpen" :title="`Calculator (${mod === '⌘' ? '⌘J' : 'Ctrl+J'})`" @click="$emit('toggle-calc')">
      <AppIcon name="calc" /><span>Calculator</span><kbd>{{ mod === '⌘' ? '⌘J' : 'Ctrl+J' }}</kbd>
    </button>
    <div v-if="mode !== 'latest'" class="months">
      <button :aria-label="from === month ? 'Previous month' : 'Move back a month'" :title="`${from === month ? 'Previous month' : 'Move back a month'} (${mod}←)`" :aria-keyshortcuts="mod === '⌘' ? 'Meta+ArrowLeft' : 'Control+ArrowLeft'" :disabled="from === months[0]" @click="$emit('step', -1)"><AppIcon name="left" /></button>
      <MonthPicker :from="from" :to="month" :months="months" :data-months="dataMonths" @set-range="(a, b) => $emit('set-range', a, b)" />
      <button :aria-label="from === month ? 'Next month' : 'Move on a month'" :title="`${from === month ? 'Next month' : 'Move on a month'} (${mod}→)`" :aria-keyshortcuts="mod === '⌘' ? 'Meta+ArrowRight' : 'Control+ArrowRight'" :disabled="month === months.at(-1)" @click="$emit('step', 1)"><AppIcon name="right" /></button>
    </div>
    <UserMenu :profile="profile" :auth="auth" :demo="demo" @sign-out="$emit('sign-out')" @leave-demo="$emit('leave-demo')" @settings="$emit('settings')" />
  </header>
</template>
