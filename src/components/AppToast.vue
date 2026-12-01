<script setup>
import AppIcon from './AppIcon.vue'

defineProps({ toast: { type: Object, default: null } })
const emit = defineEmits(['dismiss'])

function run(action) {
  action.run()
  emit('dismiss')
}
</script>

<template>
  <div v-if="toast" id="toast" role="status">
    <AppIcon v-if="toast.actions.length" name="check" />
    <span>{{ toast.message }}</span>
    <button v-for="a in toast.actions" :key="a.label" @click="run(a)">{{ a.label }}</button>
  </div>
</template>
