<script setup>
import { calcPayment, calcValue } from '../lib/calcCard.js'
import { computed, reactive, ref } from 'vue'
import { colorVar } from '../lib/colors.js'
import { signed } from '../lib/format.js'
import AppIcon from './AppIcon.vue'
import CategorySelect from './CategorySelect.vue'

// "We found payments that look like they belong in a category": suggestions for payments
// that need sorting (src/lib/suggest.js). Shown only when there are some. Apply sorts
// them; Skip hides that suggestion for good (it is saved, see useLedger).
const props = defineProps({
  suggestions: { type: Array, required: true },
  categoryColor: { type: Function, required: true },
  optionsFor: { type: Function, required: true }, // suggestion -> categories it can go in
})
const emit = defineEmits(['apply', 'dismiss', 'open'])

// A different category you picked for a suggestion, until you apply it.
const picked = reactive({})
const chosen = (g) => picked[g.key] ?? g.category
const withChoice = (g) => ({ ...g, category: chosen(g) })
const apply = (list) => emit('apply', list.map(withChoice))

const LIMIT = 5
const open = ref(true)
const expanded = ref(false)
const payments = computed(() => props.suggestions.reduce((n, g) => n + g.ids.length, 0))
const shown = computed(() => (expanded.value ? props.suggestions : props.suggestions.slice(0, LIMIT)))
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
// "netto" -> "Netto"; short names are usually written in capitals ("dsb" -> "DSB").
const title = (w) => w.split(' ').map((x) => (x.length <= 3 ? x.toUpperCase() : x[0].toUpperCase() + x.slice(1))).join(' ')

function why(g) {
  const { kind, example, count } = g.reason
  if (kind === 'same') return `You put ${plural(count, 'earlier payment', 'earlier payments')} with this name in ${g.category}.`
  if (kind === 'similar') return `Looks like "${example}", which you put in ${g.category}${count > 1 ? ` (${count} times)` : ''}.`
  return `"${title(example)}" usually belongs in ${g.category}.`
}
</script>

<template>
  <section v-if="suggestions.length" class="frame upcoming sugg" :class="{ open }">
    <button class="uptoggle" :aria-expanded="open" aria-controls="suggbody" @click="open = !open">
      <h2>Sorting suggestions</h2>
      <span class="upline">{{ plural(payments, 'payment that needs', 'payments that need') }} sorting {{ payments === 1 ? 'looks' : 'look' }} like {{ payments === 1 ? 'it belongs' : 'they belong' }} in a category</span>
      <AppIcon name="chevronDown" />
    </button>
    <div v-if="open" id="suggbody" class="panel grid-panel">
      <div v-for="g in shown" :key="g.key" class="sugg-row" v-bind="g.ids.length === 1 ? calcPayment(g.ids[0]) : calcValue(`${g.name} × ${g.ids.length}`, g.total, g.total > 0 ? 'in' : 'out')">
        <CategorySelect
          class="sugg-cat" :value="chosen(g)" :options="optionsFor(g)" :color-of="categoryColor"
          :label="`Category for ${g.name}`" @change="picked[g.key] = $event"
        />
        <div class="sugg-what">
          <button type="button" class="link" :title="'Show this payment'" @click="$emit('open', g.ids[0])">{{ g.name }}</button>
          <span v-if="g.ids.length > 1" class="dim"> × {{ g.ids.length }}</span>
          <small>{{ chosen(g) === g.category ? why(g) : `Suggested: ${g.category}. You picked ${chosen(g)}.` }}</small>
        </div>
        <span class="amt" :class="{ in: g.total > 0 }">{{ signed(g.total) }}</span>
        <span class="sugg-acts">
          <button type="button" class="primary" :aria-label="`Put ${g.name} in ${chosen(g)}`" @click="apply([g])">Apply</button>
          <button type="button" :aria-label="`Don't suggest ${g.category} for ${g.name} again`" title="Skip, and don't suggest this again" @click="$emit('dismiss', g)">Skip</button>
        </span>
      </div>
      <button v-if="suggestions.length > LIMIT" class="more" @click="expanded = !expanded">
        {{ expanded ? 'Show fewer' : `Show all ${suggestions.length}` }}
      </button>
    </div>
    <div v-if="open" class="ffoot sugg-foot">
      <span>Suggestions come from payments you sorted before and from well-known shop names.</span>
      <button v-if="suggestions.length > 1" type="button" @click="apply(suggestions)">Apply all {{ suggestions.length }}</button>
    </div>
  </section>
</template>
