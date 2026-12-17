<script setup>
import { onMounted, onUnmounted, ref, watchEffect } from 'vue'
import ConnectBank from './components/ConnectBank.vue'
import SignIn from './components/SignIn.vue'
import LedgerApp from './LedgerApp.vue'
import WarpBackground from './components/WarpBackground.vue'
import { BRAND_WARP } from './lib/warp.js'
import SettingsSheet from './components/SettingsSheet.vue'
import YourCards from './components/YourCards.vue'
import { auth } from './auth/index.js'
import * as source from './data/source.js'

// Decides what to show: loading, sign-in, the "connect your bank" screen, or your accounts.
const state = ref({ status: 'loading' })
const settingsOpen = ref(false)
const ledgerApp = ref(null) // LedgerApp, for the cards in Settings
const settingsTab = ref('account') // which tab the settings open on
function openSettings(tab) {
  settingsTab.value = tab
  settingsOpen.value = true
}
function refresh() {
  settingsOpen.value = false
  if (state.value.status === 'ready' && state.value.source === 'live') updateInBackground()
  else load({ refresh: true })
}

// The app opens with the saved copy of your data, even an old one, and then asks your
// bank for new payments behind it. They glide into place when they come (LedgerApp).
const updating = ref(false)
const updateProblem = ref(null)
let loads = 0 // a newer load (signing out, another account) makes an older update stale
async function updateInBackground() {
  const mine = loads
  updating.value = true
  updateProblem.value = null
  try {
    const result = await source.fetchNewData()
    if (mine !== loads || state.value.status !== 'ready') return
    state.value = { ...state.value, ...result, stale: false }
  } catch (error) {
    if (mine !== loads) return
    if (error.login) return load()
    updateProblem.value = error.message
  } finally {
    if (mine === loads) updating.value = false
  }
}

let stopWatching = null
let watching = null
async function load(options) {
  const mine = ++loads
  updating.value = false
  updateProblem.value = null
  state.value = { status: 'loading' }
  const result = await source.loadData(options)
  if (mine !== loads) return
  state.value = result
  if (result.status === 'ready' && result.stale) updateInBackground()
  // Signing out in another tab (or the session ending) brings this one back to sign-in.
  if (watching !== auth()) {
    stopWatching?.()
    watching = auth()
    stopWatching = watching.onChange((event, user) => {
      if (event === 'signed-out' && ['ready', 'connect'].includes(state.value.status) && state.value.source !== 'demo') load()
      if (event === 'updated' && user) setProfile(user)
    })
  }
}
function setProfile(user) {
  if (!state.value.profile) return
  // A new email only counts once it is confirmed, so keep showing the old one until then.
  state.value = { ...state.value, profile: { ...state.value.profile, name: user.name, firstName: user.firstName, lastName: user.lastName, pictureUrl: user.pictureUrl, email: user.email ?? state.value.profile.email } }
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
  settingsOpen.value = false
  state.value = { status: 'loading' }
  try {
    await auth().signOut()
  } catch {
    // Signed out on this page either way.
  }
  load()
}
async function disconnect() {
  const name = state.value.bank?.name ?? 'your bank'
  if (!confirm(`Disconnect from ${name}? cashew stops reading your accounts until you connect again.`)) return
  settingsOpen.value = false
  try {
    await source.disconnect()
  } catch (error) {
    alert(error.message)
  }
  load()
}

// Tells the landing page at / that someone is signed in in this browser, so it sends them
// straight on to the app (/login). Demo data doesn't count.
const SIGNED_IN = 'lebank-signed-in'
watchEffect(() => {
  const { status, source: from, offline } = state.value
  try {
    if ((status === 'ready' && from !== 'demo') || (status === 'connect' && !offline)) localStorage.setItem(SIGNED_IN, '1')
    else if (status === 'login' || from === 'demo') localStorage.removeItem(SIGNED_IN)
  } catch {
    // Storage off: the landing page then just shows itself.
  }
})
watchEffect(() => {
  document.title = state.value.source === 'demo' ? 'cashew (demo data)' : 'cashew'
})
onMounted(load)
onUnmounted(() => stopWatching?.())
</script>

<template>
  <div v-if="state.status === 'loading'" class="loading" role="status">
    <div class="loading-orb"><WarpBackground :colors="BRAND_WARP" :scale="0.6" :octaves="4" :swirl="0.6" :contrast="1.25" :speed="0.9" :seed="1" /></div>
    <p class="loading-title">Getting your accounts…</p>
    <p class="loading-sub">When there are new payments at your bank, this can take a little while.</p>
  </div>
  <SignIn
    v-else-if="state.status === 'login'"
    :mode="state.mode" :token="state.token" :email="state.email" :problem="state.problem"
    @signed-in="load()" @demo="showDemo"
  />
  <ConnectBank
    v-else-if="state.status === 'connect'"
    :problem="state.problem" :offline="state.offline" :configured="state.configured"
    :connected="state.connected" :bank="state.bank" :auth="state.auth"
    @demo="showDemo" @retry="load()" @disconnect="disconnect" @sign-out="signOut"
  />
  <LedgerApp
    v-else ref="ledgerApp"
    :key="`${state.source}-${state.user}`"
    :data="state.data" :source="state.source" :bank="state.bank"
    :fetched-at="state.fetchedAt" :updating="updating" :update-problem="updateProblem" :currencies="state.currencies" :auth="state.auth" :user="state.user" :profile="state.profile"
    @connect="showBank" @sign-out="signOut" @settings="openSettings" @retry-update="updateInBackground"
  />
  <SettingsSheet
    :open="settingsOpen && state.status === 'ready' && state.source !== 'demo'" :tab="settingsTab" :account="state.auth === 'ok'"
    :profile="state.profile" :bank="state.bank" :fetched-at="state.fetchedAt" :currencies="state.currencies"
    @close="settingsOpen = false" @updated="setProfile" @refresh="refresh" @disconnect="disconnect"
  ><template #bank><YourCards v-if="ledgerApp" :accounts="ledgerApp.accounts" :as-of="ledgerApp.asOf" :account-name="ledgerApp.accountName" :account-color="ledgerApp.accountColor" :set-card-digits="ledgerApp.setCardDigits" /></template></SettingsSheet>
</template>
