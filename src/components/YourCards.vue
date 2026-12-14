<script setup>
// Settings → Bank connection: every card and wallet, and the account it takes money from.
// Where the bank shows no card number you can type the last four digits (kept with your
// other choices, so they follow you to your other devices).
import { computed, ref } from 'vue'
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
  setCardDigits: { type: Function, required: true }, // (keys, digits) → false if not four digits
})
const cards = computed(() => allCards(props.accounts))
const used = (iso) => usedLabel(iso, props.asOf, { dayLabel, monthLabel })
const rowId = (c) => `${c.method}|${c.card ?? ''}|${c.accounts.join(',')}`

const problem = ref('') // the row whose digits could not be saved
const drafts = ref({}) // what you typed and has not been saved yet, by row
function save(c, input) {
  if (props.setCardDigits(c.keys, input.value)) {
    problem.value = ''
    delete drafts.value[rowId(c)]
  } else {
    problem.value = rowId(c)
    input.focus()
  }
}
</script>

<template>
  <section v-if="cards.length" class="settings-form" aria-labelledby="your-cards">
    <span id="your-cards" class="settings-label">Your cards</span>
    <p class="settings-hint">Which account each card takes the money from. Add the last four digits to tell your cards apart.</p>
    <ul class="acards-list">
      <li v-for="c in cards" :key="rowId(c)">
        <PayMethod :method="c.method" named />
        <span v-if="c.card && !c.keys.length" class="acctno" :aria-label="`ending in ${c.card}`">··{{ c.card }}</span>
        <label v-else-if="c.keys.length" class="acards-digits" :class="{ bad: problem === rowId(c) }">
          <span aria-hidden="true">··</span>
          <input
            :value="drafts[rowId(c)] ?? c.card ?? ''" inputmode="numeric" maxlength="4" placeholder="Last 4" autocomplete="off"
            :aria-label="`Last four digits of your ${c.method} card on ${c.accounts.map(accountName).join(' and ')}`"
            :aria-invalid="problem === rowId(c)"
            @input="drafts[rowId(c)] = $event.target.value" @change="save(c, $event.target)" @keydown.enter.prevent="$event.target.blur()"
          />
        </label>
        <span class="acards-use">{{ c.count }} {{ c.count === 1 ? 'payment' : 'payments' }}, last used {{ used(c.last) }}</span>
        <span class="acards-from">
          <span class="acards-arrow" aria-hidden="true">→</span>
          <span v-for="id in c.accounts" :key="id" class="acards-acct">
            <AccountMark :id="id" :color="accountColor(id)" :size="16" /><AccountLabel :label="accountName(id)" />
          </span>
        </span>
        <p v-if="problem === rowId(c)" class="acards-problem" role="alert">Please write four digits, like 1234, or leave it empty.</p>
      </li>
    </ul>
  </section>
</template>
