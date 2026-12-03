<script setup>
import { onMounted, ref, watchEffect } from 'vue'
import ConnectBank from './components/ConnectBank.vue'
import SignIn from './components/SignIn.vue'
import LedgerApp from './LedgerApp.vue'
import * as source from './data/source.js'

// Decides what to show: loading, the "connect your bank" screen, or your accounts.
const state = ref({ status: 'loading' })

async function load(options) {
  state.value = { status: 'loading' }
  state.value = await source.loadData(options)
}
function showDemo() {
  source.chooseDemo()
  load()
}
function showBank() {
  source.chooseBank()
  load()
}
async function signOut() {
  try {
    await source.signOut()
  } catch {
    // Signed out on this page either way.
  }
  load()
}
async function disconnect() {
  const name = state.value.bank?.name ?? 'your bank'
  if (!confirm(`Disconnect from ${name}? cashew stops reading your accounts until you connect again.`)) return
  try {
    await source.disconnect()
  } catch (error) {
    alert(error.message)
  }
  load()
}

watchEffect(() => {
  document.title = state.value.source === 'demo' ? 'cashew (demo data)' : 'cashew'
})
onMounted(load)
</script>

<template>
  <p v-if="state.status === 'loading'" class="loading" role="status">Getting your accounts…</p>
  <SignIn v-else-if="state.status === 'login'" @signed-in="load()" @demo="showDemo" />
  <ConnectBank
    v-else-if="state.status === 'connect'"
    :problem="state.problem" :offline="state.offline" :configured="state.configured"
    :connected="state.connected" :bank="state.bank" :auth="state.auth"
    @demo="showDemo" @retry="load()" @disconnect="disconnect" @sign-out="signOut"
  />
  <LedgerApp
    v-else
    :key="`${state.source}-${state.user}-${state.fetchedAt}`"
    :data="state.data" :source="state.source" :bank="state.bank"
    :fetched-at="state.fetchedAt" :currencies="state.currencies" :auth="state.auth" :user="state.user" :email="state.email"
    @refresh="load({ refresh: true })" @connect="showBank" @disconnect="disconnect" @sign-out="signOut"
  />
</template>
