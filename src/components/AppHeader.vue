<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { monthLabel } from '../lib/format.js'
import AccountSwitcher from './AccountSwitcher.vue'
import AppIcon from './AppIcon.vue'

defineProps({
  accounts: { type: Array, required: true },
  account: { type: Object, required: true },
  month: { type: String, required: true },
  months: { type: Array, required: true },
  sidebarOpen: Boolean,
  demo: Boolean,
  mode: { type: String, default: 'payments' },
  accountColor: { type: Function, required: true },
})
defineEmits(['pick', 'step', 'open-sidebar', 'set-account-color', 'rename-account', 'set-mode'])

// The sidebar sits under the header, so publish the header's real height.
const header = ref(null)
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
    <button id="sidetoggle" class="mobile" aria-controls="side" :aria-expanded="sidebarOpen" aria-label="Show categories" @click="$emit('open-sidebar')">
      <AppIcon name="sidebar" />
    </button>
    <strong>cashew</strong><span class="slash">/</span>
    <AccountSwitcher :accounts="accounts" :selected="account" :account-color="accountColor" @set-color="(id, c) => $emit('set-account-color', id, c)" @rename="(id, n) => $emit('rename-account', id, n)" @pick="$emit('pick', $event)" />
    <nav class="tabs viewtabs" aria-label="View">
      <button :class="{ on: mode === 'payments' }" :aria-pressed="mode === 'payments'" @click="$emit('set-mode', 'payments')">Payments</button>
      <button :class="{ on: mode === 'stats' }" :aria-pressed="mode === 'stats'" @click="$emit('set-mode', 'stats')">Statistics</button>
    </nav>
    <span v-if="demo" class="badge">Demo data, not your bank</span>
    <div class="months">
      <button aria-label="Previous month" :disabled="month === months[0]" @click="$emit('step', -1)"><AppIcon name="left" /></button>
      <b>{{ monthLabel(month) }}</b>
      <button aria-label="Next month" :disabled="month === months.at(-1)" @click="$emit('step', 1)"><AppIcon name="right" /></button>
    </div>
  </header>
</template>
