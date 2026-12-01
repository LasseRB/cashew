<script setup>
import { computed } from 'vue'

const props = defineProps({
  source: { type: String, required: true },
  bank: { type: Object, default: null },
  fetchedAt: { type: String, default: null },
  currencies: { type: Array, default: () => [] },
  auth: { type: String, default: null },
})
defineEmits(['refresh', 'connect', 'disconnect', 'sign-out'])

const updated = computed(() =>
  props.fetchedAt
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(props.fetchedAt))
    : '',
)
const otherCurrency = computed(() => props.currencies.filter((c) => c !== 'DKK'))
</script>

<template>
  <section class="panel status" aria-label="Where this data comes from">
    <template v-if="source === 'demo'">
      <p>This is made-up demo data, not your bank.</p>
      <button @click="$emit('connect')">Connect your bank</button>
    </template>
    <template v-else>
      <p>
        From {{ bank?.name ?? 'your bank' }}, updated {{ updated }}.
        <template v-if="otherCurrency.length">
          Your bank reports {{ otherCurrency.join(' and ') }}, but amounts are shown as kr.
        </template>
      </p>
      <button @click="$emit('refresh')">Get new payments</button>
      <button @click="$emit('disconnect')">Disconnect</button>
      <button v-if="auth === 'ok'" @click="$emit('sign-out')">Sign out</button>
    </template>
    <small class="legal"><a href="/privacy.html">Privacy policy</a> · <a href="/terms.html">Terms of service</a></small>
  </section>
</template>
