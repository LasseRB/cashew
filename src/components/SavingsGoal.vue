<script setup>
// A savings goal for the account shown: a jar that fills with the warp pattern as the
// balance grows towards the amount. With no goal it is one quiet link to set one.
import { computed, nextTick, ref } from 'vue'
import { kr, monthLabel } from '../lib/format.js'
import { warpPalette } from '../lib/warp.js'
import WarpBackground from './WarpBackground.vue'

const props = defineProps({
  account: { type: Object, required: true },
  goal: { type: Object, default: null }, // { name, target }
  state: { type: Object, default: null }, // { progress, left, reached, by, pace } (src/lib/review.js)
  color: { type: String, default: null },
})
const emit = defineEmits(['save', 'remove'])

const editing = ref(false)
const name = ref('')
const amount = ref('')
const problem = ref('')
const nameInput = ref(null)
async function edit() {
  name.value = props.goal?.name ?? ''
  amount.value = props.goal ? String(props.goal.target) : ''
  problem.value = ''
  editing.value = true
  await nextTick()
  nameInput.value?.focus()
}
function save() {
  // Accept "15.000", "15 000" and "15000 kr"
  const target = Number(String(amount.value).replace(/[^\d]/g, ''))
  if (!(target > 0)) {
    problem.value = 'Please write how much you want to save, for example 15000.'
    return
  }
  emit('save', { name: name.value, target })
  editing.value = false
}
function remove() {
  emit('remove')
  editing.value = false
}

const palette = computed(() => warpPalette(props.color))
const percent = computed(() => Math.round((props.state?.progress ?? 0) * 100))
const saved = computed(() => Math.max(0, Math.min(props.account.balance, props.goal?.target ?? 0)))
const outlook = computed(() => {
  const s = props.state
  if (!s) return ''
  if (s.reached) return 'You have reached your goal. Well done!'
  const pace = s.pace
  if (!pace) return 'There are no earlier months to go by yet, so there is no date yet.'
  const months = pace.months === 1 ? 'last month' : `the last ${pace.months} months`
  if (s.by) return `At the pace of ${months} (about ${kr(pace.perMonth)} a month), you get there around ${monthLabel(s.by)}.`
  return `Over ${months} this account did not grow, so there is no date yet. Putting a little aside each month gets it moving.`
})
</script>

<template>
  <form v-if="editing" class="goal goal-form" @submit.prevent="save">
    <h2>{{ goal ? 'Change the goal' : 'Set a savings goal' }}</h2>
    <p class="help">The money in {{ account.name }} counts towards it.</p>
    <label for="goal-name">What are you saving for? <small>(optional)</small></label>
    <input id="goal-name" ref="nameInput" v-model="name" maxlength="60" placeholder="For example: Summer trip" />
    <label for="goal-amount">How much do you want to save?</label>
    <input id="goal-amount" v-model="amount" inputmode="numeric" placeholder="For example: 15000" :aria-invalid="Boolean(problem)" aria-describedby="goal-problem" />
    <p v-if="problem" id="goal-problem" class="goal-problem" role="alert">{{ problem }}</p>
    <div class="goal-buttons">
      <button class="primary">Save goal</button>
      <button type="button" @click="editing = false">Cancel</button>
      <button v-if="goal" type="button" class="link goal-remove" @click="remove">Remove the goal</button>
    </div>
  </form>

  <section v-else-if="goal && state" class="goal" aria-labelledby="goal-title">
    <div class="goal-jar" role="img" :aria-label="`${percent}% of the goal`">
      <div class="goal-fill" :style="{ height: `${percent}%` }">
        <WarpBackground :colors="palette" :seed="9" :scale="0.55" :octaves="4" :swirl="0.5" :contrast="1.2" :speed="0.35" />
      </div>
      <span v-for="tick in [75, 50, 25]" :key="tick" class="goal-tick" :style="{ bottom: `${tick}%` }"><i></i>{{ tick }}%</span>
    </div>
    <div class="goal-text">
      <small>Saving up for</small>
      <h2 id="goal-title">{{ goal.name || 'A goal' }}</h2>
      <p class="goal-amount">{{ kr(saved) }}</p>
      <p class="goal-of">of {{ kr(goal.target) }} · {{ state.reached ? 'reached' : `${percent}% there, ${kr(state.left)} to go` }}</p>
      <p class="goal-outlook">{{ outlook }}</p>
      <div class="goal-buttons"><button type="button" @click="edit">Change the goal</button></div>
    </div>
  </section>

  <p v-else class="goal-add"><button type="button" class="link" @click="edit">Saving up for something? Set a goal</button></p>
</template>
