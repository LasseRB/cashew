<script setup>
import { computed } from 'vue'

// An account's short label ("Superløn …9878"): the name as it is, and the digits
// that tell same-named accounts apart in the number font.
const props = defineProps({ label: { type: String, required: true } })
const parts = computed(() => props.label.match(/^(.*?)( …\d+)?$/))
</script>

<template>
  <span class="acctlabel">{{ parts[1] }}<span v-if="parts[2]" class="num">{{ parts[2] }}</span></span>
</template>
