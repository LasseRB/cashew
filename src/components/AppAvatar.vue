<script setup>
import { colorVar } from '../lib/colors.js'
import { initials } from '../lib/format.js'

defineProps({ name: { type: String, required: true }, color: { type: String, default: null } })
</script>

<template>
  <span class="ava" :class="{ tint: color }" :style="color && { '--tint': colorVar(color) }" aria-hidden="true">{{ initials(name) }}</span>
</template>
