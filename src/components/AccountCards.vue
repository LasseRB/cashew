<script setup>
// The cards and wallets that take money from an account, and what the bank says about the
// account. Banks don't list cards on an account, so they are read from its card payments
// (src/lib/cards.js). For "All accounts" it lists every card with the account it pays from.
import { computed } from 'vue'
import { dayLabel, kr, monthLabel } from '../lib/format.js'
import AccountLabel from './AccountLabel.vue'
import AccountMark from './AccountMark.vue'
import PayMethod from './PayMethod.vue'

const props = defineProps({
  account: { type: Object, required: true },
  accounts: { type: Array, required: true },
  asOf: { type: String, required: true },
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
})

const isAll = computed(() => props.account.id === 'all')
// [{ method, card, count, last, accounts: [id] }]: for one account its own cards, for all
// of them each card once, with every account it has paid from.
const cards = computed(() => {
  if (!isAll.value) return (props.account.cards ?? []).map((c) => ({ ...c, accounts: [props.account.id] }))
  const merged = new Map()
  for (const a of props.accounts) {
    for (const c of a.cards ?? []) {
      const key = `${c.method}|${c.card ?? ''}`
      const m = merged.get(key) ?? { ...c, count: 0, accounts: [] }
      m.count += c.count
      if (c.last > m.last) m.last = c.last
      m.accounts.push(a.id)
      merged.set(key, m)
    }
  }
  return [...merged.values()].sort((a, b) => b.last.localeCompare(a.last))
})

// "Today", "12 December" this year, "March 2025" before.
const used = (iso) =>
  iso === props.asOf ? 'today' : iso.slice(0, 4) === props.asOf.slice(0, 4) ? dayLabel(iso) : monthLabel(iso)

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
    <h2 id="acards-title">{{ isAll ? 'Your cards' : 'About this account' }}</h2>
    <dl v-if="facts.length && !isAll" class="facts acards-facts">
      <div v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
    </dl>
    <template v-if="cards.length">
      <h3 v-if="!isAll">Cards that pay from it</h3>
      <p class="acards-help">
        {{ isAll ? 'Which account each card takes the money from.' : 'When you pay with these, the money comes out of this account.' }}
        Read from your card payments, as your bank doesn't list cards.
      </p>
      <ul class="acards-list">
        <li v-for="c in cards" :key="`${c.method}|${c.card}`">
          <PayMethod :method="c.method" named />
          <span v-if="c.card" class="acctno" :aria-label="`ending in ${c.card}`">··{{ c.card }}</span>
          <span class="acards-use">{{ c.count }} {{ c.count === 1 ? 'payment' : 'payments' }}, last used {{ used(c.last) }}</span>
          <span v-if="isAll" class="acards-from">
            <span class="acards-arrow" aria-hidden="true">→</span>
            <span v-for="id in c.accounts" :key="id" class="acards-acct">
              <AccountMark :id="id" :color="accountColor(id)" :size="16" /><AccountLabel :label="accountName(id)" />
            </span>
          </span>
        </li>
      </ul>
    </template>
  </section>
</template>
