<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { connectBank, listBanks } from '../data/source.js'

const props = defineProps({
  problem: { type: String, default: null },
  offline: Boolean,
  configured: Boolean,
  connected: Boolean,
  bank: { type: Object, default: null },
  auth: { type: String, default: null },
})
defineEmits(['demo', 'retry', 'disconnect', 'sign-out'])

const COUNTRIES = ['DK', 'SE', 'NO', 'FI', 'DE', 'NL', 'GB', 'ES', 'FR', 'IT', 'PL', 'EE', 'LV', 'LT', 'AT', 'BE']
const regionName = new Intl.DisplayNames(['en'], { type: 'region' })

const country = ref('DK')
const banks = ref([])
const query = ref('')
const loading = ref(false)
const error = ref('')
const busy = ref(null)

const canPick = computed(() => props.configured && !props.connected)
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return banks.value.filter((b) => b.name.toLowerCase().includes(q))
})
// Only a sandbox application lists the made-up test bank, so its note shows only then.
const sandbox = computed(() => banks.value.some((b) => b.name === 'Mock ASPSP'))

async function loadBanks() {
  loading.value = true
  error.value = ''
  try {
    banks.value = await listBanks(country.value)
  } catch (e) {
    banks.value = []
    error.value = e.message
  }
  loading.value = false
}
async function pick(bank) {
  busy.value = bank.name
  error.value = ''
  try {
    await connectBank(bank)
  } catch (e) {
    error.value = e.message
    busy.value = null
  }
}

watch(country, loadBanks)
onMounted(() => canPick.value && loadBanks())
</script>

<template>
  <div class="connect">
    <strong class="brand">cashew</strong>
    <h1>{{ connected ? 'Could not get your accounts' : 'Connect your bank' }}</h1>
    <p v-if="!connected" class="lead">
      You log in on your bank's own website and choose which accounts cashew may read.
      It can only look; it cannot move money. You can disconnect at any time.
    </p>

    <div v-if="problem" class="panel note" role="alert">{{ problem }}</div>

    <div v-if="connected || offline || !configured" class="actions">
      <button class="primary" @click="$emit('retry')">Try again</button>
      <button v-if="connected" @click="$emit('disconnect')">Disconnect {{ bank?.name ?? 'bank' }}</button>
    </div>

    <section v-if="canPick" class="frame">
      <div class="fhead">
        <h2>Choose your bank</h2>
        <select v-model="country" aria-label="Country">
          <option v-for="c in COUNTRIES" :key="c" :value="c">{{ regionName.of(c) }}</option>
        </select>
      </div>
      <div class="panel banks">
        <input v-model="query" type="search" placeholder="Search banks" aria-label="Search banks" />
        <p v-if="loading" class="muted">Loading banks…</p>
        <p v-else-if="error" class="muted" role="alert">{{ error }}</p>
        <p v-else-if="!shown.length" class="muted">No banks match.</p>
        <ul v-else>
          <li v-for="b in shown" :key="b.name">
            <button :disabled="busy !== null" @click="pick(b)">
              <img v-if="b.logo" :src="b.logo" alt="" loading="lazy" />
              <span>{{ b.name }}</span>
              <span v-if="b.name === 'Mock ASPSP'" class="badge plain">Test bank</span>
              <span v-else-if="b.beta" class="badge plain">Beta</span>
              <small v-if="busy === b.name">Opening your bank…</small>
            </button>
          </li>
        </ul>
      </div>
      <small class="ffoot">
        Through Enable Banking.
        <template v-if="sandbox">This is a test (sandbox) setup, so banks are test versions: "Mock ASPSP" is a made-up bank for trying things out.</template>
      </small>
    </section>

    <p class="demo">
      Just looking? <button class="link" @click="$emit('demo')">Use made-up demo data</button>
      <template v-if="auth === 'ok'"> · <button class="link" @click="$emit('sign-out')">Sign out</button></template>
    </p>
    <p class="legal"><a href="/privacy.html">Privacy policy</a> · <a href="/terms.html">Terms of service</a></p>
  </div>
</template>
