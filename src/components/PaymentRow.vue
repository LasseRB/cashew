<script setup>
import { dayLabel, signed } from '../lib/format.js'
import { UNSORTED } from '../lib/finance.js'
import { colorVar } from '../lib/colors.js'
import AppAvatar from './AppAvatar.vue'
import { useColorMenu } from '../composables/useColorMenu.js'

const props = defineProps({
  payment: { type: Object, required: true },
  options: { type: Array, required: true },
  accountName: { type: String, required: true },
  showDate: Boolean,
  accountColor: { type: String, default: null },
  categoryColor: { type: String, default: null },
})
const emit = defineEmits(['categorise', 'set-category-color'])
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
  <div class="tx" :class="{ tint: categoryColor }" :style="categoryColor && { '--tint': colorVar(categoryColor) }" :draggable="!payment.transferTo" @dragstart="drag" @contextmenu="chooseColor">
    <div class="who" :title="payment.name">
      <AppAvatar :name="payment.name" />
      <div>
        <strong>{{ payment.name }}</strong>
        <small>{{ showDate ? `${dayLabel(payment.date)} · ` : '' }}<i v-if="accountColor" class="dot" :style="{ background: colorVar(accountColor) }"></i>{{ accountName }}</small>
      </div>
    </div>
    <span v-if="payment.transferTo" class="badge plain moved">Your own money</span>
    <select v-else :value="payment.category" :class="{ need: payment.category === UNSORTED }" :aria-label="`Category for ${payment.name}`" @change="change">
      <option v-for="c in options" :key="c" :value="c">{{ c }}</option>
    </select>
    <span class="amt" :class="{ in: !payment.transferTo && payment.amount > 0 }">{{ signed(payment.amount) }}</span>
  </div>
</template>
