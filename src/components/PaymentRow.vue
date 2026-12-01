<script setup>
import { dayLabel, signed } from '../lib/format.js'
import { UNSORTED } from '../lib/finance.js'
import { colorVar } from '../lib/colors.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import { useColorMenu } from '../composables/useColorMenu.js'

const props = defineProps({
  payment: { type: Object, required: true },
  options: { type: Array, required: true },
  accountName: { type: String, required: true },
  showDate: Boolean,
  note: { type: String, default: '' },
  selected: Boolean, // its details are open
  accountColor: { type: String, default: null },
  categoryColor: { type: String, default: null },
})
const emit = defineEmits(['categorise', 'set-category-color', 'open'])
// Clicking a payment (anywhere but its category menu) opens its details.
function open(event) {
  if (event.target.closest('select')) return
  emit('open', props.payment.id)
}
const openColorMenu = useColorMenu()
// Right-click a payment to colour its category (not for unsorted payments or transfers).
function chooseColor(event) {
  const name = props.payment.category
  if (props.payment.transferTo || name === UNSORTED) return
  openColorMenu(event, { label: `Colour for ${name}`, value: props.categoryColor, onPick: (c) => emit('set-category-color', name, c) })
}

function change(event) {
  const wanted = event.target.value
  // Show the stored value until the parent accepts the change.
  event.target.value = props.payment.category
  emit('categorise', props.payment.id, wanted)
}
const drag = (event) => event.dataTransfer.setData('text/plain', props.payment.id)
</script>

<template>
  <div class="tx" :class="{ tint: categoryColor, selected }" :style="categoryColor && { '--tint': colorVar(categoryColor) }" :draggable="!payment.transferTo" @dragstart="drag" @contextmenu="chooseColor" @click="open">
    <button type="button" class="who" :data-payment="payment.id" :title="note || payment.name" :aria-label="`Details for ${payment.name}`" @click.stop="emit('open', payment.id)">
      <AppAvatar :name="payment.name" />
      <div>
        <strong>{{ payment.name }}<AppIcon v-if="note" name="note" class="has-note" /></strong>
        <small>{{ showDate ? `${dayLabel(payment.date)} · ` : '' }}<i v-if="accountColor" class="dot" :style="{ background: colorVar(accountColor) }"></i><AccountLabel :label="accountName" /></small>
      </div>
    </button>
    <span v-if="payment.transferTo" class="badge plain moved">Your own money</span>
    <select v-else :value="payment.category" :class="{ need: payment.category === UNSORTED }" :aria-label="`Category for ${payment.name}`" @change="change">
      <option v-for="c in options" :key="c" :value="c">{{ c }}</option>
    </select>
    <span class="amt" :class="{ in: !payment.transferTo && payment.amount > 0 }">{{ signed(payment.amount) }}</span>
  </div>
</template>
