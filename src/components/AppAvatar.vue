<script setup>
import { computed } from 'vue'
import { colorVar } from '../lib/colors.js'
import { initials } from '../lib/format.js'
import { brandLogo } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'

// `brand`: show a known service's logo (Netflix, Spotify, ...) in place of the letters.
const props = defineProps({ name: { type: String, required: true }, color: { type: String, default: null }, brand: Boolean })
const logo = computed(() => (props.brand ? logoUrl(brandLogo(props.name)) : undefined))
</script>

<template>
  <span v-if="logo" class="ava logo" aria-hidden="true"><img :src="logo" alt="" /></span>
  <span v-else class="ava" :class="{ tint: color }" :style="color && { '--tint': colorVar(color) }" aria-hidden="true">{{ initials(name) }}</span>
</template>
