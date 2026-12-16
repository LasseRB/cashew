<script setup>
import { computed, inject } from 'vue'
import { colorVar } from '../lib/colors.js'
import { initials } from '../lib/format.js'
import { brandLogo } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'

// `brand`: a payee's picture. The one you chose for it (a logo or your own picture, given
// by LedgerApp as 'payee-picture'), else a known service's logo (Netflix, Spotify, ...),
// else the letters.
const props = defineProps({ name: { type: String, required: true }, color: { type: String, default: null }, brand: Boolean })
const pictureFor = inject('payee-picture', (name) => {
  const logo = brandLogo(name)
  return logo ? { logo } : null
})
const picture = computed(() => (props.brand ? pictureFor(props.name) : null))
// A logo: one of the app's own, or one found in the picture window (kept as a small image).
const logo = computed(() => (picture.value?.logo ? logoUrl(picture.value.logo) : picture.value?.icon ? picture.value.image : undefined))
</script>

<template>
  <span v-if="logo" class="ava logo" aria-hidden="true"><img :src="logo" alt="" /></span>
  <span v-else-if="picture?.image" class="ava photo" aria-hidden="true"><img :src="picture.image" alt="" /></span>
  <span v-else class="ava" :class="{ tint: color }" :style="color && { '--tint': colorVar(color) }" aria-hidden="true">{{ initials(name) }}</span>
</template>
