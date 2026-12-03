<script setup>
import { computed, ref, watch } from 'vue'
import { dayLabel, kr, signed } from '../lib/format.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  items: { type: Array, required: true },
  outlook: { type: Object, required: true },
  asOf: { type: String, required: true },
  account: { type: Object, required: true },
  accountName: { type: Function, required: true },
})
const LIMIT = 5
// Folded to one line by default, so the payment list stays near the top.
const open = ref(false)
const expanded = ref(false)
watch(() => props.account.id, () => (expanded.value = false))
const count = computed(() => `${props.items.length} ${props.items.length === 1 ? 'payment' : 'payments'}`)
const shown = computed(() => (expanded.value ? props.items : props.items.slice(0, LIMIT)))
</script>

<template>
  <section class="frame upcoming" :class="{ open }">
    <button class="uptoggle" :aria-expanded="open" aria-controls="upbody" @click="open = !open">
      <h2>Coming up</h2>
      <span v-if="!items.length" class="upline">Nothing found in the next 31 days</span>
      <span v-else-if="outlook.afterOut >= 0" class="upline">{{ count }} · about <b>{{ kr(outlook.afterOut) }}</b> left after them</span>
      <span v-else class="upline">{{ count }} · short by about <b class="short">{{ kr(outlook.afterOut) }}</b> before new money</span>
      <AppIcon name="chevronDown" />
    </button>
    <div v-if="open" id="upbody" class="panel grid-panel">
      <small class="upwhen help">The 31 days after {{ dayLabel(asOf) }}, whichever month you view.</small>
      <div v-if="items.length" class="upsum">
        <template v-if="outlook.afterOut >= 0">
          <span>After these payments, you'd have about</span><b>{{ kr(outlook.afterOut) }}</b>
        </template>
        <template v-else>
          <span>Before any new money arrives, you'd be short by about</span><b class="short">{{ kr(outlook.afterOut) }}</b>
        </template>
        <small>
          <template v-if="outlook.comingIn">Counting {{ kr(outlook.comingIn) }} expected in, the result is {{ signed(outlook.afterBoth) }}. Check that it arrives in time. </template>
          This does not include every payment, such as everyday shopping.
        </small>
      </div>
      <div v-for="p in shown" :key="`${p.date}|${p.account}|${p.name}|${p.amount}`" class="up">
        <div class="who">
          <AppAvatar :name="p.name" brand />
          <div><strong>{{ p.name }}</strong><small>{{ dayLabel(p.date) }} · <AccountLabel :label="accountName(p.account)" /></small></div>
        </div>
        <span class="badge" :class="p.source === 'scheduled' ? 'info' : 'plain'" :title="p.source === 'scheduled' ? 'Listed by the bank. It can still change.' : 'Our guess from earlier months.'">
          {{ p.source === 'scheduled' ? 'Scheduled' : 'Expected' }}
        </span>
        <span class="amt" :class="{ in: p.amount > 0 }">{{ signed(p.amount) }}</span>
      </div>
      <div v-if="!items.length" class="empty">Nothing found for this account. There may still be payments we don't know about.</div>
      <button v-if="items.length > LIMIT" class="more" @click="expanded = !expanded">
        {{ expanded ? 'Show fewer' : `Show all ${items.length}` }}
      </button>
    </div>
    <div v-if="open" class="ffoot"><b>Scheduled</b>: listed by the bank. <b>Expected</b>: our guess from earlier months.</div>
  </section>
</template>
