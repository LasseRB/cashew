<script setup>
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { COLORS, colorName, colorVar } from '../lib/colors.js'
import AppIcon from './AppIcon.vue'
import ColorWheel from './ColorWheel.vue'

const props = defineProps({
  state: { type: Object, required: true }, // from provideColorMenu
  custom: { type: Array, required: true }, // your own colours, "#rrggbb"
})
const emit = defineEmits(['pick', 'close', 'add-custom', 'remove-custom', 'act'])

const menu = ref(null)
const pos = ref({ left: '0px', top: '0px' })
const making = ref(false)
const draft = ref('#3b82f6')
const name = ref('') // the Name field, for accounts and categories
const nameError = ref('')
const removing = ref(false) // asking before a category is deleted
// Which payments a category is offered for; at least one box stays ticked.
const show = ref('both')
const showsOut = () => show.value !== 'in'
const showsIn = () => show.value !== 'out'
function toggleShow(dir) {
  const out = dir === 'out' ? !showsOut() : showsOut()
  const inc = dir === 'in' ? !showsIn() : showsIn()
  if (!out && !inc) return
  show.value = out && inc ? 'both' : out ? 'out' : 'in'
  props.state.show?.onChange(show.value)
}
const moveTo = ref('')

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
    removing.value = false
    moveTo.value = props.state.remove?.options[0] ?? ''
    name.value = props.state.rename?.value ?? ''
    nameError.value = ''
    show.value = props.state.show?.value ?? 'both'
    listen(open)
    if (!open) return
    await place()
    if (props.state.rename) return menu.value?.querySelector('.cmname input')?.select()
    ;(menu.value?.querySelector('.cmaction') ?? menu.value?.querySelector('[aria-pressed="true"]') ?? menu.value?.querySelector('button'))?.focus()
  },
)
watch([making, removing], place)
onUnmounted(() => listen(false))

function keydown(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    emit('close')
  }
}
// onRename may return a message (e.g. the name is taken); then the menu stays open.
function rename(value) {
  const problem = props.state.rename?.onRename(value)
  if (typeof problem === 'string' && problem) nameError.value = problem
  else emit('close')
}
async function askRemove() {
  removing.value = true
  await nextTick()
  menu.value?.querySelector('.cmremove select, .cmremove .danger')?.focus()
}
function remove() {
  props.state.remove?.onRemove(moveTo.value)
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
    <form v-if="state.rename" class="cmname" @submit.prevent="rename(name)">
      <label for="cm-name">Name</label>
      <div class="cmname-row">
        <input id="cm-name" v-model="name" maxlength="60" autocomplete="off" :aria-invalid="Boolean(nameError)" aria-describedby="cm-name-error" @input="nameError = ''" />
        <button type="submit">Save</button>
      </div>
      <small v-if="nameError" id="cm-name-error" class="cmerror" role="alert">{{ nameError }}</small>
      <button v-if="state.rename.value !== state.rename.original" type="button" class="link" @click="rename('')">
        Use the bank's name ({{ state.rename.original }})
      </button>
      <fieldset v-if="state.show" class="cmshow">
        <legend>Show for</legend>
        <label><input type="checkbox" :checked="showsOut()" :disabled="showsOut() && !showsIn()" @change="toggleShow('out')" /> Money out</label>
        <label><input type="checkbox" :checked="showsIn()" :disabled="showsIn() && !showsOut()" @change="toggleShow('in')" /> Money in</label>
      </fieldset>
      <div class="cmsub">Colour</div>
    </form>
    <template v-if="state.actions.length">
      <button v-for="a in state.actions" :key="a.label" type="button" class="cmaction" :class="{ danger: a.icon === 'trash' }" @click="emit('act', a)">
        <span>{{ a.label }}</span><AppIcon :name="a.icon" />
      </button>
      <template v-if="state.colors">
        <div class="cmsep" role="separator"></div>
        <div class="cmsub">{{ state.label }}</div>
      </template>
    </template>
    <template v-if="state.colors">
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
    </template>
    <template v-if="state.remove">
      <button v-if="!removing" type="button" class="cmdelete" @click="askRemove">Delete category</button>
      <form v-else class="cmremove" @submit.prevent="remove">
        <p v-if="state.remove.count">
          {{ state.remove.count === 1 ? '1 payment has' : `${state.remove.count} payments have` }} the category
          <b>{{ state.remove.name }}</b>. Move {{ state.remove.count === 1 ? 'it' : 'them' }} to:
        </p>
        <p v-else>Delete <b>{{ state.remove.name }}</b>? No payments have this category.</p>
        <select v-if="state.remove.count" v-model="moveTo" aria-label="Move payments to">
          <option v-for="o in state.remove.options" :key="o" :value="o">{{ o }}</option>
        </select>
        <div class="cmactions">
          <button type="button" @click="removing = false">Cancel</button>
          <button type="submit" class="danger">{{ state.remove.count ? 'Move and delete' : 'Delete' }}</button>
        </div>
      </form>
    </template>
  </div>
</template>
