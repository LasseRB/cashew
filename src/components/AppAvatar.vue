<script setup>
import { computed, inject, ref, watch } from 'vue'
import { colorVar } from '../lib/colors.js'
import { initials } from '../lib/format.js'
import { logoDevUrl } from '../lib/logoDev.js'
import { brandLogo } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'

// `brand`: a payee's picture. The one you chose for it (a logo or your own picture, given
// by LedgerApp as 'payee-picture'), else a known service's logo (Netflix, Spotify, ...),
// else a shop's logo from Logo.dev, else the letters.
const props = defineProps({ name: { type: String, required: true }, color: { type: String, default: null }, brand: Boolean })
const pictureFor = inject('payee-picture', (name) => {
  const logo = brandLogo(name)
  return logo ? { logo } : null
})
const picture = computed(() => (props.brand ? pictureFor(props.name) : null))
// A logo: one of the app's own, one found in the picture window (kept as a small image), or
// one fetched from Logo.dev. One Logo.dev has no logo for shows the letters.
const failed = ref('')
const logo = computed(() => {
  const p = picture.value
  if (p?.logo) return logoUrl(p.logo)
  if ((p?.icon || p?.site) && p.image) return p.image
  const url = p?.site ? logoDevUrl(p.site) : undefined
  return url && url !== failed.value ? url : undefined
})
watch(() => props.name, () => (failed.value = ''))
const onError = () => (failed.value = logo.value ?? '')
</script>

<template>
  <span v-if="logo" class="ava logo" aria-hidden="true"><img :src="logo" alt="" @error="onError" /></span>
  <span v-else-if="picture?.image" class="ava photo" aria-hidden="true"><img :src="picture.image" alt="" /></span>
  <span v-else class="ava" :class="{ tint: color }" :style="color && { '--tint': colorVar(color) }" aria-hidden="true">{{ initials(name) }}</span>
</template>
