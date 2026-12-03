<script setup>
import AppIcon from './AppIcon.vue'
import MonthPicker from './MonthPicker.vue'

// Back a month, pick a month or range, on a month. Lives in the header on wide
// screens and next to the page heading on small ones.
defineProps({
  month: { type: String, required: true }, // the last month shown
  from: { type: String, required: true }, // the first month shown
  months: { type: Array, required: true },
  dataMonths: { type: Array, default: () => [] },
})
defineEmits(['set-range', 'step'])
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
</script>

<template>
  <div class="months">
    <button :aria-label="from === month ? 'Previous month' : 'Move back a month'" :title="`${from === month ? 'Previous month' : 'Move back a month'} (${mod}←)`" :aria-keyshortcuts="mod === '⌘' ? 'Meta+ArrowLeft' : 'Control+ArrowLeft'" :disabled="from === months[0]" @click="$emit('step', -1)"><AppIcon name="left" /></button>
    <MonthPicker :from="from" :to="month" :months="months" :data-months="dataMonths" @set-range="(a, b) => $emit('set-range', a, b)" />
    <button :aria-label="from === month ? 'Next month' : 'Move on a month'" :title="`${from === month ? 'Next month' : 'Move on a month'} (${mod}→)`" :aria-keyshortcuts="mod === '⌘' ? 'Meta+ArrowRight' : 'Control+ArrowRight'" :disabled="month === months.at(-1)" @click="$emit('step', 1)"><AppIcon name="right" /></button>
  </div>
</template>
