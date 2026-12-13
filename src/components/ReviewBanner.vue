<script setup>
// An invitation to the review (MonthStory.vue) on the moving warp pattern: at the top of
// Statistics, and on Latest early in a month for last month (there with a button to hide it).
import { MOOD_WARP } from '../lib/warp.js'
import AppIcon from './AppIcon.vue'
import WarpBackground from './WarpBackground.vue'

defineProps({
  title: { type: String, required: true },
  text: { type: String, default: '' },
  mood: { type: String, default: 'calm' }, // 'calm' or 'busy', as in the review
  dismissible: Boolean,
})
defineEmits(['open', 'dismiss'])
</script>

<template>
  <section class="review-banner" :aria-label="title">
    <WarpBackground :colors="MOOD_WARP[mood]" :seed="3" :scale="0.9" :octaves="4" :swirl="0.45" :contrast="1.2" :speed="0.25" />
    <p><b>{{ title }}</b><small v-if="text">{{ text }}</small></p>
    <button type="button" class="glass" @click="$emit('open')">Open the review</button>
    <button v-if="dismissible" type="button" class="x" aria-label="Hide this" title="Hide this" @click="$emit('dismiss')"><AppIcon name="close" /></button>
  </section>
</template>
