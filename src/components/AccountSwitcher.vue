<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { accountLabels, balanceText } from '../lib/format.js'
import { cardName } from '../lib/cards.js'
import AccountLabel from './AccountLabel.vue'
import AccountMark from './AccountMark.vue'
import AppIcon from './AppIcon.vue'
import { methodLogos } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'
import { useColorMenu } from '../composables/useColorMenu.js'

const props = defineProps({
  accounts: { type: Array, required: true },
  selected: { type: Object, required: true },
  accountColor: { type: Function, required: true },
})
const emit = defineEmits(['pick', 'set-color', 'rename'])
const openColorMenu = useColorMenu()
// Right-click an account to rename it or pick its colour ("All accounts" has neither).
function chooseColor(event, a) {
  if (a.id === 'all') return
  openColorMenu(event, {
    label: a.name,
    value: props.accountColor(a.id),
    onPick: (c) => emit('set-color', a.id, c),
    rename: { value: a.name, original: a.bankName ?? a.name, onRename: (name) => emit('rename', a.id, name) },
  })
}

const open = ref(false)
const query = ref('')
const highlight = ref(0)
const top = ref(48)
const trigger = ref(null)
const popup = ref(null)
const input = ref(null)

const labels = computed(() => accountLabels(props.accounts))
// Each logo once ("Visa/Dankort" and "Visa" share one): the row has room for logos only;
// the full list is in its title.
const logosOf = (a) => [...new Set(a.cards.flatMap((c) => methodLogos(c.method)))].map(logoUrl).filter(Boolean)
const cardList = (a) => a.cards.map(cardName).join(', ')
// Find by name or account number.
const shown = computed(() =>
  props.accounts.filter((a) => `${a.name} ${a.number ?? ''}`.toLowerCase().includes(query.value.toLowerCase())),
)

async function setOpen(value) {
  open.value = value
  if (!value) return
  query.value = ''
  highlight.value = Math.max(0, props.accounts.findIndex((a) => a.id === props.selected.id))
  top.value = trigger.value.getBoundingClientRect().bottom + 6
  await nextTick()
  input.value.focus()
}
function pick(id) {
  emit('pick', id)
  setOpen(false)
  trigger.value.focus()
}
function step(by) {
  const n = shown.value.length || 1
  highlight.value = (highlight.value + by + n) % n
}
function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    // Not while the mobile category drawer covers the header.
    if (!trigger.value.closest('[inert]')) setOpen(!open.value)
  } else if (e.key === 'Escape' && open.value) {
    setOpen(false)
    trigger.value.focus()
  }
}
function onPointer(e) {
  // Picking a colour or a name in the colour menu (opened from a row) keeps the list open.
  if (e.target.closest?.('.colormenu')) return
  if (!popup.value?.contains(e.target) && !trigger.value.contains(e.target)) open.value = false
}
onMounted(() => {
  document.addEventListener('keydown', onKey)
  document.addEventListener('pointerdown', onPointer)
})
onUnmounted(() => {
  document.removeEventListener('keydown', onKey)
  document.removeEventListener('pointerdown', onPointer)
})
</script>

<template>
  <button id="switch" ref="trigger" aria-haspopup="true" :aria-expanded="open" @click="setOpen(!open)" @contextmenu="chooseColor($event, selected)">
    <AccountMark :id="selected.id" :color="accountColor(selected.id)" /><AccountLabel class="switch-name" :label="labels.get(selected.id) ?? selected.name" /><AppIcon name="switcher" />
  </button>
  <div v-if="open" id="pop" ref="popup" :style="{ top: `${top}px` }">
    <label class="search">
      <AppIcon name="search" />
      <input
        id="find" ref="input" v-model="query" placeholder="Find account…" aria-label="Find account"
        @input="highlight = 0"
        @keydown.down.prevent="step(1)"
        @keydown.up.prevent="step(-1)"
        @keydown.enter="shown[highlight] && pick(shown[highlight].id)"
      />
    </label>
    <div class="heading">Accounts</div>
    <div id="list">
      <button v-for="(a, i) in shown" :key="a.id" class="acct" :class="{ sel: i === highlight }" @click="pick(a.id)" @contextmenu="chooseColor($event, a)">
        <AccountMark :id="a.id" :color="accountColor(a.id)" :size="28" />
        <span class="acct-text">
          <span class="acct-name">{{ a.name }}</span><small v-if="a.number" class="acctno">{{ a.number }}</small>
          <span v-if="a.cards?.length" class="acct-cards paylogos" role="img" :aria-label="`Cards that pay from it: ${cardList(a)}`" :title="`Cards that pay from it: ${cardList(a)}`">
            <img v-for="src in logosOf(a)" :key="src" :src="src" alt="" />
          </span>
        </span>
        <small class="acct-bal">{{ balanceText(a.balance) }}</small>
        <span class="tick"><AppIcon v-if="a.id === selected.id" name="check" /></span>
      </button>
      <div v-if="!shown.length" class="empty">No account found.</div>
    </div>
    <div class="foot"><kbd>↑</kbd><kbd>↓</kbd> move <kbd>↵</kbd> select <kbd>esc</kbd> close</div>
  </div>
</template>
