<script setup>
// What the bank says about the account shown, and the cards that take money from it
// (read from its card payments, see src/lib/cards.js). Every card with its account is
// under Settings → Bank connection (YourCards.vue).
import { computed } from 'vue'
import { dayLabel, kr, monthLabel } from '../lib/format.js'
import { usedLabel } from '../lib/cards.js'
import PayMethod from './PayMethod.vue'

const props = defineProps({
  account: { type: Object, required: true },
  asOf: { type: String, required: true },
})

const cards = computed(() => props.account.cards ?? [])
const used = (iso) => usedLabel(iso, props.asOf, { dayLabel, monthLabel })

const info = computed(() => props.account.info ?? {})
const facts = computed(() =>
  [
    ['Kind', info.value.type],
    ['Product', info.value.product !== props.account.bankName ? info.value.product : undefined],
    ['Currency', info.value.currency],
    ['For', info.value.use === 'Business' ? 'A business' : info.value.use === 'Private' ? 'Private use' : undefined],
    ['Credit limit', info.value.creditLimit != null ? kr(info.value.creditLimit) : undefined],
    ['From the bank', info.value.about],
  ].filter(([, v]) => v),
)
</script>

<template>
  <section v-if="cards.length || facts.length" class="acards" aria-labelledby="acards-title">
    <h2 id="acards-title">About this account</h2>
    <dl v-if="facts.length" class="facts acards-facts">
      <div v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
    </dl>
    <template v-if="cards.length">
      <h3>Cards that pay from it</h3>
      <p class="acards-help">When you pay with these, the money comes out of this account.</p>
      <ul class="acards-list">
        <li v-for="c in cards" :key="`${c.method}|${c.card}`">
          <PayMethod :method="c.method" named />
          <span v-if="c.card" class="acctno" :aria-label="`ending in ${c.card}`">··{{ c.card }}</span>
          <span class="acards-use">{{ c.count }} {{ c.count === 1 ? 'payment' : 'payments' }}, last used {{ used(c.last) }}</span>
        </li>
      </ul>
    </template>
  </section>
</template>
