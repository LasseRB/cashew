<script setup>
// A small square of the warp pattern in an account's colour, so accounts are easy to tell
// apart. A still picture (see warpStill.js); "All accounts" and accounts without a colour
// use the blue, purple and pink of the sign-in screen.
import { computed } from 'vue'
import { warpPalette } from '../lib/warp.js'
import { warpStill } from '../lib/warpStill.js'

const props = defineProps({
  id: { type: String, required: true }, // the account's id, so same-coloured accounts still differ
  color: { type: String, default: null },
  size: { type: Number, default: 20 },
})
const colors = computed(() => warpPalette(props.color))
// A steady number from the id: the same account always gets the same picture
const seed = computed(() => [...props.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 10)
const src = computed(() => warpStill({ colors: colors.value, size: props.size, seed: seed.value, scale: 0.35, octaves: 4, swirl: 0.35, contrast: 1.2 }))
</script>

<template>
  <span class="amark" :style="{ width: `${size}px`, height: `${size}px`, background: colors[1] }" aria-hidden="true">
    <img v-if="src" :src="src" alt="" />
  </span>
</template>
