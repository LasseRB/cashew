<script setup>
import { computed, ref, watch } from 'vue'
import { hexToHsv, hsvToHex, isHex } from '../lib/colors.js'

// Pick a colour: the angle on the wheel is the hue, the distance from the middle
// how strong it is, and the slider how bright.
const model = defineModel({ type: String, default: '#3b82f6' })

const start = hexToHsv(isHex(model.value) ? model.value : '#3b82f6')
const hue = ref(start.h)
const sat = ref(start.s)
const bright = ref(Math.round(start.v * 100))
const typed = ref(model.value)
const wheel = ref(null)

const hex = computed(() => hsvToHex(hue.value, sat.value, bright.value / 100))
watch(hex, (value) => {
  model.value = value
  typed.value = value
})

const marker = computed(() => {
  const a = (hue.value * Math.PI) / 180
  return { left: `${50 + Math.sin(a) * sat.value * 50}%`, top: `${50 - Math.cos(a) * sat.value * 50}%` }
})

function fromPointer(e) {
  const r = wheel.value.getBoundingClientRect()
  const dx = e.clientX - (r.left + r.width / 2)
  const dy = e.clientY - (r.top + r.height / 2)
  hue.value = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
  sat.value = Math.min(1, Math.hypot(dx, dy) / (r.width / 2))
}
function down(e) {
  wheel.value.setPointerCapture(e.pointerId)
  fromPointer(e)
}
function move(e) {
  if (wheel.value.hasPointerCapture(e.pointerId)) fromPointer(e)
}
// Arrow keys: left/right turn the hue, up/down change the strength.
function key(e) {
  const steps = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key]
  if (!steps) return
  e.preventDefault()
  hue.value = (hue.value + steps[0] + 360) % 360
  sat.value = Math.min(1, Math.max(0, sat.value + steps[1]))
}
function typedHex() {
  const value = typed.value.trim().startsWith('#') ? typed.value.trim() : `#${typed.value.trim()}`
  if (!isHex(value)) return
  const hsv = hexToHsv(value)
  hue.value = hsv.h
  sat.value = hsv.s
  bright.value = Math.round(hsv.v * 100)
}
</script>

<template>
  <div class="wheelbox">
    <div
      ref="wheel" class="wheel" role="slider" tabindex="0" aria-label="Colour: arrow keys change hue and strength"
      :aria-valuenow="Math.round(hue)" aria-valuemin="0" aria-valuemax="360" :aria-valuetext="hex"
      :style="{ '--dim': 1 - bright / 100 }"
      @pointerdown="down" @pointermove="move" @keydown="key"
    >
      <i class="mark" :style="{ ...marker, background: hex }"></i>
    </div>
    <label class="bright">
      <span>Brightness</span>
      <input v-model.number="bright" type="range" min="15" max="100" />
    </label>
    <label class="hexrow">
      <i class="dot" :style="{ background: hex }"></i>
      <input v-model="typed" maxlength="7" aria-label="Colour code" spellcheck="false" @change="typedHex" @keydown.enter.prevent="typedHex" />
    </label>
  </div>
</template>
