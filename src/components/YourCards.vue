<script setup>
// Settings → Bank connection: every card and wallet, and the account it takes money from.
import { computed } from 'vue'
import { dayLabel, monthLabel } from '../lib/format.js'
import { allCards, usedLabel } from '../lib/cards.js'
import AccountLabel from './AccountLabel.vue'
import AccountMark from './AccountMark.vue'
import PayMethod from './PayMethod.vue'

const props = defineProps({
  accounts: { type: Array, required: true }, // [{ id, cards }] from useLedger
  asOf: { type: String, required: true },
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
})
const cards = computed(() => allCards(props.accounts))
const used = (iso) => usedLabel(iso, props.asOf, { dayLabel, monthLabel })
</script>

<template>
  <section v-if="cards.length" class="settings-form" aria-labelledby="your-cards">
    <span id="your-cards" class="settings-label">Your cards</span>
    <p class="settings-hint">Which account each card takes the money from.</p>
    <ul class="acards-list">
      <li v-for="c in cards" :key="`${c.method}|${c.card}`">
        <PayMethod :method="c.method" named />
        <span v-if="c.card" class="acctno" :aria-label="`ending in ${c.card}`">··{{ c.card }}</span>
        <span class="acards-use">{{ c.count }} {{ c.count === 1 ? 'payment' : 'payments' }}, last used {{ used(c.last) }}</span>
        <span class="acards-from">
          <span class="acards-arrow" aria-hidden="true">→</span>
          <span v-for="id in c.accounts" :key="id" class="acards-acct">
            <AccountMark :id="id" :color="accountColor(id)" :size="16" /><AccountLabel :label="accountName(id)" />
          </span>
        </span>
      </li>
    </ul>
  </section>
</template>
