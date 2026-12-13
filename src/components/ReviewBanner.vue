<script setup>
// Early in a month, on Latest: an invitation to see how last month went (MonthStory.vue).
import { monthName } from '../lib/format.js'
import { MOOD_WARP } from '../lib/warp.js'
import AppIcon from './AppIcon.vue'
import WarpBackground from './WarpBackground.vue'

defineProps({
  month: { type: String, required: true },
  mood: { type: String, default: 'calm' },
})
defineEmits(['open', 'dismiss'])
</script>

<template>
  <section class="review-banner" :aria-label="`${monthName(month)} in review`">
    <WarpBackground :colors="MOOD_WARP[mood]" :seed="3" :scale="0.9" :octaves="4" :swirl="0.45" :contrast="1.2" :speed="0.25" />
    <p><b>Your {{ monthName(month) }} in review</b><small>What came in, what went out, and where it went.</small></p>
    <button type="button" class="glass" @click="$emit('open')">See how it went</button>
    <button type="button" class="x" aria-label="Hide this" title="Hide this" @click="$emit('dismiss')"><AppIcon name="close" /></button>
  </section>
</template>
