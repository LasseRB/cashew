<script setup>
// Choosing a payee's round picture (in a payment's details): one of the app's logos, your
// own picture (a person, a shop), the letters, or back to our guess. It shows by every
// payment with the same name (src/lib/pictures.js).
import { computed, inject, ref } from 'vue'
import { BRAND_CHOICES } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'
import { shrinkImage } from '../lib/shrinkImage.js'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({ name: { type: String, required: true } })
const emit = defineEmits(['pick', 'close'])
const pictureFor = inject('payee-picture', () => null)
const current = computed(() => pictureFor(props.name))

const file = ref(null)
const problem = ref('')
const busy = ref(false)
async function upload(e) {
  const chosen = e.target.files?.[0]
  e.target.value = ''
  if (!chosen) return
  problem.value = ''
  busy.value = true
  try {
    emit('pick', { image: await shrinkImage(chosen) })
  } catch (err) {
    problem.value = err.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="picker" aria-labelledby="picker-title">
    <div class="picker-head">
      <AppAvatar :name="name" brand />
      <div>
        <h3 id="picker-title">Picture for “{{ name }}”</h3>
        <p class="help">Shows by every payment with this name.</p>
      </div>
      <button type="button" class="sheet-close" aria-label="Close picture choice" @click="emit('close')"><AppIcon name="close" /></button>
    </div>

    <div class="picker-own">
      <button type="button" :disabled="busy" @click="file.click()"><AppIcon name="plus" />{{ busy ? 'Making it small…' : 'Upload your own picture' }}</button>
      <button v-if="!current?.letters" type="button" @click="emit('pick', { letters: true })">Use letters</button>
      <button v-if="current?.chosen" type="button" @click="emit('pick', null)"><AppIcon name="undo" />Back to our guess</button>
      <input ref="file" type="file" accept="image/*" hidden @change="upload" />
    </div>
    <p v-if="problem" class="goal-problem" role="alert">{{ problem }}</p>
    <p class="help">A picture of a person or a shop works well. It is cut to a small square and kept with your other choices, so your other devices show it too.</p>

    <h4>Or pick a logo</h4>
    <div class="picker-logos" role="list">
      <button
        v-for="b in BRAND_CHOICES" :key="b.logo" type="button" role="listitem" :class="{ on: current?.logo === b.logo }"
        :aria-pressed="current?.logo === b.logo" :title="b.label" @click="emit('pick', { logo: b.logo })"
      >
        <span class="ava logo"><img :src="logoUrl(b.logo)" alt="" /></span>
        <small>{{ b.label }}</small>
      </button>
    </div>
  </section>
</template>
