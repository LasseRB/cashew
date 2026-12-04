<script setup>
// Saved for later: payments you want to come back to, for example to ask the shop or
// the bank about one. Right-click any payment (or use the bookmark in its details) to
// save it. Newest saved first; your note on each shows under it.
import { dayLabel, signed } from '../lib/format.js'
import { colorVar } from '../lib/colors.js'
import { UNSORTED } from '../lib/finance.js'
import { calcPayment } from '../lib/calcCard.js'
import { usePaymentMenu } from '../composables/usePaymentMenu.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import PayMethod from './PayMethod.vue'

defineProps({
  items: { type: Array, required: true }, // [{ mark, payment }], payment null when gone (see savedList in useLedger)
  elsewhere: { type: Number, default: 0 }, // saved on other accounts
  account: { type: Object, required: true },
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
  categoryColor: { type: Function, required: true },
  noteFor: { type: Function, required: true },
  openId: { type: String, default: null },
})
const emit = defineEmits(['open', 'unsave', 'forget'])
const menu = usePaymentMenu()
const savedOn = (iso) => dayLabel(iso.slice(0, 10))
</script>

<template>
  <section class="latest saved" aria-labelledby="saved-title">
    <div class="latest-head">
      <div>
        <h1 id="saved-title">Saved for later</h1>
        <p class="help">
          Payments you want to come back to, like one to ask about or check. Right-click any payment and
          choose Save for later. A note in its details helps you remember why.
        </p>
      </div>
    </div>

    <div v-if="!items.length" class="panel latest-empty">
      <strong>Nothing saved{{ account.id === 'all' ? '' : ` on ${account.name}` }}</strong>
      <p v-if="elsewhere">You have {{ elsewhere }} saved on other accounts. Pick All accounts to see them.</p>
      <p v-else>Right-click a payment anywhere in cashew and choose Save for later. It stays here until you take it out.</p>
    </div>

    <div v-else class="panel tl-items">
      <div v-for="{ mark, payment } in items" :key="`${mark.id}-${mark.savedAt}`" class="lpay seeable">
        <button
          v-if="payment" type="button" class="lrow" :class="{ selected: openId === payment.id }"
          :data-payment="payment.id" v-bind="calcPayment(payment.id)" :aria-label="`Details for ${payment.name}`"
          @click="emit('open', payment.id)" @contextmenu="menu.open($event, payment.id)"
        >
          <AppAvatar :name="payment.name" :color="categoryColor(payment.category)" brand />
          <span class="lwhat">
            <strong>{{ payment.name }}</strong>
            <small>
              {{ dayLabel(payment.date) }} ·
              <i v-if="accountColor(payment.account)" class="dot" :style="{ background: colorVar(accountColor(payment.account)) }"></i><AccountLabel :label="accountName(payment.account)" />
              <template v-if="!payment.transferTo"> · <span :class="{ todo: payment.category === UNSORTED }">{{ payment.category }}</span></template>
              <template v-if="payment.method"> · <PayMethod :method="payment.method" /></template>
            </small>
            <small v-if="noteFor(payment.id)" class="savednote"><AppIcon name="note" />{{ noteFor(payment.id) }}</small>
            <small v-else class="savednote dim">Saved {{ savedOn(mark.savedAt) }}</small>
          </span>
          <span class="amt" :class="{ in: !payment.transferTo && payment.amount > 0 }">{{ signed(payment.amount) }}</span>
        </button>
        <div v-else class="lrow gone">
          <AppAvatar :name="mark.name" brand />
          <span class="lwhat">
            <strong>{{ mark.name }}</strong>
            <small>{{ dayLabel(mark.date) }} · <AccountLabel :label="accountName(mark.account)" /> · No longer in your bank's data</small>
          </span>
          <span class="amt dim">{{ signed(mark.amount) }}</span>
        </div>
        <button
          type="button" class="lseen" title="Remove from saved" :aria-label="`Remove ${payment?.name ?? mark.name} from saved`"
          @click="payment ? emit('unsave', payment.id) : emit('forget', mark)"
        ><AppIcon name="unbookmark" /></button>
      </div>
    </div>
  </section>
</template>
