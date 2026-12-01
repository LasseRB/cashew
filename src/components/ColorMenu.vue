<script setup>
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { COLORS, colorName, colorVar } from '../lib/colors.js'
import ColorWheel from './ColorWheel.vue'

const props = defineProps({
  state: { type: Object, required: true }, // from provideColorMenu
  custom: { type: Array, required: true }, // your own colours, "#rrggbb"
})
const emit = defineEmits(['pick', 'close', 'add-custom', 'remove-custom'])

const menu = ref(null)
const pos = ref({ left: '0px', top: '0px' })
const making = ref(false)
const draft = ref('#3b82f6')
const name = ref('') // the Name field, for accounts

// Keep the menu on screen: flip left or up when it would run off the edge.
async function place() {
  await nextTick()
  if (!menu.value) return
  const { width, height } = menu.value.getBoundingClientRect()
  const { x, y } = props.state
  const left = Math.max(8, Math.min(x, innerWidth - width - 8))
  const top = y + height + 8 > innerHeight ? Math.max(8, y - height - 8) : y
  pos.value = { left: `${left}px`, top: `${top}px` }
}

function onPointer(e) {
  if (!menu.value?.contains(e.target)) emit('close')
}
const onScroll = () => emit('close')
function listen(on) {
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', onPointer, true)
  window[method]('resize', onScroll)
  window[method]('scroll', onScroll, true)
}
// Also when it moves straight to another item (right-click while open).
watch(
  () => [props.state.open, props.state.x, props.state.y, props.state.label],
  async ([open]) => {
    making.value = false
    name.value = props.state.rename?.value ?? ''
    listen(open)
    if (!open) return
    await place()
    if (props.state.rename) return menu.value?.querySelector('.cmname input')?.select()
    menu.value?.querySelector('[aria-pressed="true"]')?.focus() ?? menu.value?.querySelector('button')?.focus()
  },
)
watch(making, place)
onUnmounted(() => listen(false))

function keydown(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    emit('close')
  }
}
function rename(value) {
  props.state.rename?.onRename(value)
  emit('close')
}
function addDraft() {
  emit('add-custom', draft.value)
  emit('pick', draft.value)
}
</script>

<template>
  <div
    v-if="state.open" ref="menu" class="colormenu" role="dialog" :aria-label="state.label"
    :style="pos" @keydown="keydown" @contextmenu.prevent
  >
    <div class="cmhead">{{ state.label }}</div>
    <form v-if="state.rename" class="cmname" @submit.prevent="rename(name)">
      <label for="cm-name">Name</label>
      <div class="cmname-row">
        <input id="cm-name" v-model="name" maxlength="60" autocomplete="off" />
        <button type="submit">Save</button>
      </div>
      <button v-if="state.rename.value !== state.rename.original" type="button" class="link" @click="rename('')">
        Use the bank's name ({{ state.rename.original }})
      </button>
      <div class="cmsub">Colour</div>
    </form>
    <div class="swatches-grid">
      <button
        v-for="c in COLORS" :key="c" type="button" class="swatch" :title="colorName(c)" :aria-label="colorName(c)"
        :aria-pressed="c === state.value" :style="{ background: colorVar(c) }" @click="emit('pick', c)"
      ></button>
      <button
        v-for="c in custom" :key="c" type="button" class="swatch" :title="`${colorName(c)}. Right-click to delete.`"
        :aria-label="colorName(c)" :aria-pressed="c === state.value" :style="{ background: c }"
        @click="emit('pick', c)" @contextmenu.prevent.stop="emit('remove-custom', c)"
      ></button>
      <button type="button" class="swatch none" title="No colour" aria-label="No colour" :aria-pressed="!state.value" @click="emit('pick', null)"></button>
    </div>
    <button v-if="!making" type="button" class="cmnew" @click="making = true">+ New colour</button>
    <div v-else class="cmmake">
      <ColorWheel v-model="draft" />
      <div class="cmactions">
        <button type="button" @click="making = false">Cancel</button>
        <button type="button" class="primary" @click="addDraft">Add and use</button>
      </div>
    </div>
  </div>
</template>
