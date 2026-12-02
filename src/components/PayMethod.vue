<script setup>
// How a payment was made: the card or wallet logo, with its name next to it when `named`.
// A method without a logo shows its name.
import { computed } from 'vue'
import { methodLogos } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'

const props = defineProps({ method: { type: String, required: true }, named: Boolean })
const logos = computed(() => methodLogos(props.method).map(logoUrl).filter(Boolean))
</script>

<template>
  <span class="paymethod" :class="{ named }">
    <template v-if="logos.length">
      <span class="paylogos" role="img" :aria-label="method" :title="method">
        <img v-for="src in logos" :key="src" :src="src" alt="" />
      </span>
      <span v-if="named">{{ method }}</span>
    </template>
    <span v-else>{{ method }}</span>
  </span>
</template>
