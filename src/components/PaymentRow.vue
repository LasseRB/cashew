<script setup>
import { dayLabel, signed } from '../lib/format.js'
import { colorVar } from '../lib/colors.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import CategorySelect from './CategorySelect.vue'
import PayMethod from './PayMethod.vue'
import { usePaymentMenu } from '../composables/usePaymentMenu.js'
import { calcPayment } from '../lib/calcCard.js'

const props = defineProps({
  payment: { type: Object, required: true },
  options: { type: Array, required: true },
  accountName: { type: String, required: true },
  showDate: Boolean,
  note: { type: String, default: '' },
  selected: Boolean, // its details are open
  accountColor: { type: String, default: null },
  categoryColor: { type: String, default: null },
  colorOf: { type: Function, required: true }, // any category's colour, for the picker
})
const emit = defineEmits(['categorise', 'set-category-color', 'open'])
// Clicking a payment (anywhere but its category menu) opens its details.
function open(event) {
  if (event.target.closest('.csel')) return
  emit('open', props.payment.id)
}
// Right-click a payment to save it for later or colour its category (see usePaymentMenu).
const menu = usePaymentMenu()

// Drag onto a category to sort it (not moves between your own accounts), or onto the calculator.
const drag = (event) => !props.payment.transferTo && event.dataTransfer.setData('text/plain', props.payment.id)
</script>

<template>
  <div class="tx" :data-glide="payment.id" :class="{ tint: categoryColor, selected, planned: payment.planned }" :style="categoryColor && { '--tint': colorVar(categoryColor) }" v-bind="calcPayment(payment.id)" @dragstart="drag" @contextmenu="menu.open($event, payment.id)" @click="open">
    <button type="button" class="who" :data-payment="payment.id" :title="note || payment.name" :aria-label="`Details for ${payment.name}`" @click.stop="emit('open', payment.id)">
      <AppAvatar :name="payment.name" brand />
      <div>
        <strong class="named"><span>{{ payment.name }}</span><AppIcon v-if="note" name="note" class="has-note" /><AppIcon v-if="menu.isSaved(payment.id)" name="bookmark" class="is-saved" /><span v-if="payment.planned" class="badge info planned" title="Your bank will send this later. Not counted in your totals yet.">Planned</span></strong>
        <small>{{ showDate ? `${dayLabel(payment.date)} · ` : '' }}<i v-if="accountColor" class="dot" :style="{ background: colorVar(accountColor) }"></i><AccountLabel :label="accountName" /><template v-if="payment.method"> · <PayMethod :method="payment.method" /></template></small>
      </div>
    </button>
    <span v-if="payment.transferTo" class="badge plain moved">Your own money</span>
    <CategorySelect
      v-else :value="payment.category" :options="options" :color-of="colorOf"
      :label="`Category for ${payment.name}`" @change="emit('categorise', payment.id, $event)"
    />
    <span class="amt" :data-calc-pay="payment.id" :class="{ in: !payment.transferTo && payment.amount > 0 }">{{ signed(payment.amount) }}</span>
  </div>
</template>
