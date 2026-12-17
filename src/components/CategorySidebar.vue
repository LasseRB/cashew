<script setup>
import { computed, ref } from 'vue'
import { UNSORTED } from '../lib/finance.js'
import { kr } from '../lib/format.js'
import { colorVar } from '../lib/colors.js'
import { calcValue } from '../lib/calcCard.js'
import AppIcon from './AppIcon.vue'
import DashGrid from './DashGrid.vue'
import { useColorMenu } from '../composables/useColorMenu.js'

const props = defineProps({
  demo: Boolean,
  rows: { type: Array, required: true },
  categories: { type: Array, required: true },
  direction: { type: String, required: true },
  selected: { type: Array, default: () => [] }, // the categories the payment list is filtered to
  totalAmount: { type: Number, required: true },
  open: Boolean,
  away: Boolean, // faded out of view (only Payments and Statistics use categories)
  gone: Boolean, // takes no room, so the page gets the full width
  addCategory: { type: Function, required: true },
  categoryColor: { type: Function, required: true },
  categoryUse: { type: Function, required: true }, // how many payments have a category
  renameCategory: { type: Function, required: true }, // (name, newName) -> error message or null
  showFor: { type: Function, required: true }, // name -> 'out' | 'in' | 'both'
  period: { type: String, default: '' }, // the months and account shown, for names in the calculator
})
const emit = defineEmits(['set-show', 'remove', 'select', 'reorder', 'toggle-direction', 'drop-payment', 'close', 'set-color'])

// Categories can be dragged by their grip to change the order; "Needs sorting" stays last.
const byName = computed(() => Object.fromEntries(props.rows.map((r) => [r.name, r])))
const cards = computed(() => props.rows.map((r) => ({ id: r.name, label: r.name, x: 0, w: 12, fixed: r.name === UNSORTED })))
function reorder(layout) {
  emit('reorder', layout.map((l) => l.id).filter((id) => props.categories.includes(id)))
}
const openColorMenu = useColorMenu()
// Press its dot, right-click a category (or press the menu key on it) to rename, colour or delete it.
function chooseColor(event, name) {
  if (!props.categories.includes(name)) return
  openColorMenu(event, { label: `Colour for ${name}`, value: props.categoryColor(name), onPick: (c) => emit('set-color', name, c),
    rename: { value: name, original: name, onRename: (value) => props.renameCategory(name, value) },
    show: { value: props.showFor(name), onChange: (value) => emit('set-show', name, value) },
    remove: {
      name,
      count: props.categoryUse(name),
      options: [UNSORTED, ...props.categories.filter((c) => c !== name)],
      onRemove: (moveTo) => emit('remove', name, moveTo),
    },
  })
}
const name = ref('')
const error = ref('')
const dropTarget = ref(null)
const max = computed(() => Math.max(1, ...props.rows.map((r) => r.value)))
const share = (v) => (props.totalAmount ? Math.round((v / props.totalAmount) * 100) : 0)

function submit() {
  if (!name.value.trim()) return
  if (props.addCategory(name.value)) {
    name.value = ''
    error.value = ''
  } else error.value = 'That category already exists.'
}
// Only payments can be dropped on a category (not a category dragged to the calculator).
const isPayment = (event) => event.dataTransfer.types.includes('text/plain')
function over(event, category) {
  if (!isPayment(event)) return
  event.preventDefault()
  dropTarget.value = category
}
function drop(event, category) {
  dropTarget.value = null
  if (!isPayment(event)) return
  event.preventDefault()
  emit('drop-payment', event.dataTransfer.getData('text/plain'), category)
}
</script>

<template>
  <aside id="side" :class="{ open, away, gone }" aria-labelledby="cattitle">
    <div class="sidebrand"><strong>cashew</strong><span v-if="demo" class="badge">Demo data, not your bank</span></div>
    <div class="shead">
      <h2 id="cattitle">{{ direction === 'out' ? 'Where it went' : 'Where it came from' }}</h2>
      <button class="mobile sideclose" aria-label="Close categories" @click="$emit('close')"><AppIcon name="close" /></button>
    </div>
    <div class="tools">
      <button @click="$emit('toggle-direction')">{{ direction === 'out' ? 'Show money in' : 'Show money out' }}</button>
    </div>
    <div id="cats">
      <DashGrid class="catgrid" single :gap="2" :cards="cards" @update:layout="reorder">
      <template #card="{ id }">
      <div
        v-for="row in [byName[id]].filter(Boolean)" :key="row.name" class="cat"
        :class="{ income: direction === 'in', quiet: !row.value, sel: selected.includes(row.name), drop: dropTarget === row.name }"
        @dragover="over($event, row.name)"
        @dragleave="dropTarget = null"
        @drop="drop($event, row.name)"
        @contextmenu="chooseColor($event, row.name)"
        v-bind="calcValue(`${row.name}, ${period}`, row.value, direction, { shift: false })"
      >
        <button
          v-if="categories.includes(row.name)" type="button" class="swatchbtn catdot"
          :aria-label="`Colour, name or delete for ${row.name}`" title="Choose a colour, rename or delete"
          @click="chooseColor($event, row.name)"
        ><i class="dot" :class="{ none: !categoryColor(row.name) }" :style="{ background: colorVar(categoryColor(row.name)) }"></i></button>
        <button
          class="pick" :aria-pressed="selected.includes(row.name)" title="Click to show only this category; shift-click to add it to the filter"
          @mousedown="$event.shiftKey && $event.preventDefault()" @click="$emit('select', row.name, $event.shiftKey)"
        >
          <span class="row1">
            <span class="cname">{{ row.name }}</span>
            <span><b>{{ kr(row.value) }}</b> <small>{{ share(row.value) }}%</small></span>
          </span>
          <span class="track"><i :style="{ width: `${(row.value / max) * 100}%`, background: colorVar(categoryColor(row.name)) }"></i></span>
        </button>
      </div>
      </template>
      </DashGrid>
    </div>
    <form id="add" @submit.prevent="submit">
      <input v-model="name" placeholder="New category" maxlength="30" aria-label="New category name" @input="error = ''" />
      <button>Add</button>
    </form>
    <div class="sfoot" :class="{ help: !error }" role="status">{{ error || 'Drag a category by its grip to reorder. Drag a payment onto a category to sort it. Press its dot (or right-click) to rename, colour or delete.' }}</div>
  </aside>
</template>
