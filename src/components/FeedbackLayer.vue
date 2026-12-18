<script setup>
// Notes on the app, a little like comments in Vercel's toolbar. Switched on in Settings →
// App settings ("Notes on the app"): right-click anything and pick "Add a note here" to write
// what should change. On things that have their own right-click menu (payments, categories,
// accounts, bills) it is the last item of that menu (LedgerApp passes it to the colour menu);
// anywhere else this component shows the menu itself, through the same colour menu.
// Each open note shows as a pin where it was left; the button in the bottom right corner lists them.
// The people who run cashew see everyone's notes (the backend decides, server/feedback.js),
// hear about new ones when they log in, and get a daily email.
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { useColorMenu } from '../composables/useColorMenu.js'
import { useAppSettings } from '../composables/useAppSettings.js'
import { addNote, deleteNote, listNotes, replyToNote, setNoteStatus } from '../data/feedback.js'
import { anchorAt, locate, pageLabel, pointedAt, targetText } from '../lib/annotate.js'

const props = defineProps({
  view: { type: Object, required: true }, // useLedger's view: which page is shown
  accountName: { type: Function, required: true },
  storageKey: { type: String, required: true },
})
const emit = defineEmits(['go', 'toast'])

const settings = useAppSettings()
const notes = ref([])
const owner = ref(false)
const me = ref(null)
const loaded = ref(false)

const open = computed(() => notes.value.filter((n) => n.status === 'open'))
const fromOthers = (n) => n.account !== me.value
// Seen: the newest note or reply you had seen in the list, kept in this browser.
const seenKey = `${props.storageKey}-notes-seen`
const seenUntil = ref((() => {
  try { return localStorage.getItem(seenKey) ?? '' } catch { return '' }
})())
// What others wrote since then: new notes (only owners see others' notes) and replies.
const newNotes = computed(() => (owner.value ? open.value.filter((n) => fromOthers(n) && n.createdAt > seenUntil.value) : []))
const newReplies = computed(() => notes.value.flatMap((n) => (n.replies ?? []).filter((r) => fromOthers(r) && r.createdAt > seenUntil.value)))
const unseen = computed(() => [...newNotes.value, ...newReplies.value])
function markSeen() {
  const times = notes.value.flatMap((n) => [n.createdAt, ...(n.replies ?? []).map((r) => r.createdAt)])
  const newest = times.reduce((a, t) => (t > a ? t : a), seenUntil.value)
  seenUntil.value = newest
  try { localStorage.setItem(seenKey, newest) } catch { /* works, just won't remember */ }
}
// The button shows when notes are switched on, for an owner while there are open notes, and
// for anyone with a reply they haven't seen.
const active = computed(() => settings.notesOn || (owner.value && open.value.length > 0) || unseen.value.length > 0)

async function load() {
  try {
    const out = await listNotes()
    notes.value = out.notes
    owner.value = out.owner
    me.value = out.me
  } catch {
    // No backend (or signed out): no notes. The app works the same.
  }
  loaded.value = true
}

// --- Where things are on the page -------------------------------------------------------
const here = computed(() => ({ mode: props.view.mode, part: props.view.mode === 'bills' ? props.view.billsPart : null }))
const onThisPage = (n) => n.page?.mode === here.value.mode && (here.value.mode !== 'bills' || (n.page.part ?? 'bills') === here.value.part)
const pins = ref([]) // { note, x, y, found } for the open notes on this page
function place() {
  if (!active.value) return (pins.value = [])
  pins.value = open.value.filter(onThisPage).map((note) => ({ note, ...locate(note.anchor ?? {}) }))
}
let frame = 0
const placeSoon = () => {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; place() })
}
let timer
watch([open, here, active], async () => {
  await nextTick()
  place()
  setTimeout(place, 350) // after the page slides in
}, { deep: true })

// --- Leaving a note ----------------------------------------------------------------------
const draft = ref(null) // { x, y, anchor, target, page, text }
const saving = ref(false)
const draftBox = ref(null)
const menu = useColorMenu()

// Our own pins and popovers, and the right-click menu, are never what a note is about.
const ours = (el) => el?.closest?.('.notes-layer, .notes-ui, .colormenu')
function underPointer(x, y) {
  return document.elementsFromPoint(x, y).find((el) => !ours(el) && el !== document.documentElement && el !== document.body)
}
// Starts a note about what is at (x, y) in the window.
async function noteAt(x, y) {
  picked.value = null
  await nextTick() // the right-click menu is gone
  const el = underPointer(x, y)
  if (!el) return
  const target = pointedAt(el)
  draft.value = {
    x,
    y,
    anchor: anchorAt(target, x, y),
    target: targetText(target),
    page: {
      mode: here.value.mode,
      part: here.value.part,
      account: props.view.account,
      label: pageLabel({ ...here.value, accountName: props.view.account === 'all' ? null : props.accountName(props.view.account) }),
    },
    text: '',
  }
  await nextTick()
  draftBox.value?.querySelector('textarea')?.focus()
}
// A right-click anywhere without its own menu: a menu with just "Add a note here". Fields
// and links keep the browser's own menu (copy, paste, open in a new tab).
function rightClick(e) {
  if (!settings.notesOn || e.defaultPrevented || ours(e.target)) return
  if (e.target.closest?.('input, textarea, select, a[href], [contenteditable="true"]')) return
  menu(e, { label: 'Notes', actions: [], colors: false })
}
async function save() {
  const d = draft.value
  if (!d?.text.trim() || saving.value) return
  saving.value = true
  try {
    const note = await addNote({ text: d.text, page: d.page, anchor: d.anchor, target: d.target, viewport: { w: window.innerWidth, h: window.innerHeight } })
    notes.value = [...notes.value, note]
    draft.value = null
    emit('toast', owner.value ? 'Note saved.' : 'Note saved. It will be passed on.')
  } catch (error) {
    emit('toast', `Couldn't save the note: ${error.message}`)
  }
  saving.value = false
}
function draftKeys(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    draft.value = null
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
}

// --- Reading and handling notes ---------------------------------------------------------
const picked = ref(null) // the pin whose note is open
const listOpen = ref(false)
const listShows = ref('open') // 'open' or 'done'
const listed = computed(() => [...notes.value.filter((n) => n.status === listShows.value)].reverse()) // newest first
const doneCount = computed(() => notes.value.length - open.value.length)
const confirmDelete = ref(null)
const flash = ref(null)
const listClose = ref(null)

const shownFrom = ref('') // what was seen when the list opened, to mark what's new in it
const isNew = (x) => fromOthers(x) && x.createdAt > shownFrom.value
const hasNew = (n) => (owner.value && isNew(n)) || (n.replies ?? []).some(isNew)
function openList() {
  picked.value = null
  shownFrom.value = seenUntil.value
  listOpen.value = true
  markSeen()
  nextTick(() => listClose.value?.focus())
}
async function setStatus(note, status) {
  try {
    const changed = await setNoteStatus(note.id, status)
    notes.value = notes.value.map((n) => (n.id === note.id ? changed : n))
    if (picked.value?.note.id === note.id) picked.value = null
  } catch (error) {
    emit('toast', error.message)
  }
}
// Replies: a question back from you, or an answer from the writer.
const replyText = reactive({}) // note id → what is being written
const replying = ref(null)
async function reply(note) {
  const text = (replyText[note.id] ?? '').trim()
  if (!text || replying.value) return
  replying.value = note.id
  try {
    const changed = await replyToNote(note.id, text)
    notes.value = notes.value.map((n) => (n.id === note.id ? changed : n))
    if (picked.value?.note.id === note.id) picked.value = { ...picked.value, note: changed }
    replyText[note.id] = ''
    markSeen()
  } catch (error) {
    emit('toast', `Couldn't send the reply: ${error.message}`)
  }
  replying.value = null
}
function replyKeys(e, note) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) reply(note)
}

async function remove(note) {
  if (confirmDelete.value !== note.id) return (confirmDelete.value = note.id)
  confirmDelete.value = null
  try {
    await deleteNote(note.id)
  } catch (error) {
    if (error.status !== 404) return emit('toast', error.message)
  }
  notes.value = notes.value.filter((n) => n.id !== note.id)
  if (picked.value?.note.id === note.id) picked.value = null
}
// Takes you to the page a note was left on and points at its pin.
async function show(note) {
  listOpen.value = false
  emit('go', note.page ?? {})
  await new Promise((r) => setTimeout(r, 400)) // the page slides in
  place()
  const pin = pins.value.find((p) => p.note.id === note.id)
  if (pin && (pin.y < 60 || pin.y > window.innerHeight - 60)) {
    window.scrollBy({ top: pin.y - window.innerHeight / 2, behavior: 'smooth' })
    await new Promise((r) => setTimeout(r, 400))
    place()
  }
  flash.value = note.id
  setTimeout(() => { if (flash.value === note.id) flash.value = null }, 1600)
  if (note.status === 'open') picked.value = pins.value.find((p) => p.note.id === note.id) ?? null
}

const initial = (n) => (n.author?.name || n.author?.email || '?').trim().charAt(0).toUpperCase()
const who = (n) => (n.account === me.value ? 'You' : n.author?.name || n.author?.email || 'Someone')
function when(iso) {
  const d = new Date(iso)
  const day = (x) => x.toDateString()
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (day(d) === day(new Date())) return `today ${time}`
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return `yesterday ${time}`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
}
const canChange = (n) => owner.value || n.account === me.value
// Keeps a popover inside the window.
const popStyle = (x, y, w = 300, h = 220) => ({
  left: `${Math.max(8, Math.min(x + 14, window.innerWidth - w - 8))}px`,
  top: `${Math.max(8, Math.min(y + 14, window.innerHeight - h - 8))}px`,
})

function keys(e) {
  if (e.key !== 'Escape') return
  if (picked.value) picked.value = null
  else if (listOpen.value) listOpen.value = false
  else return
  e.stopPropagation()
}

onMounted(async () => {
  window.addEventListener('scroll', placeSoon, { passive: true })
  window.addEventListener('resize', placeSoon)
  window.addEventListener('keydown', keys, true)
  window.addEventListener('contextmenu', rightClick)
  timer = setInterval(place, 1000) // the page can move under a pin (data coming in, a panel folding)
  await load()
  place()
  // A link from the daily email (/login?note=…) opens that note.
  const params = new URLSearchParams(location.search)
  const linked = params.get('note')
  if (linked) {
    params.delete('note')
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`)
    const note = notes.value.find((n) => n.id === linked)
    if (note) {
      markSeen()
      return show(note)
    }
  }
  // At login: new notes from others (for owners) and replies you haven't seen.
  const fresh = newNotes.value
  const answers = newReplies.value
  if (fresh.length || answers.length) {
    const names = [...new Set(unseen.value.map(who))].join(' and ')
    const what = [
      fresh.length && `left ${fresh.length === 1 ? 'a note' : `${fresh.length} notes`} on the app`,
      answers.length && `replied ${answers.length === 1 ? 'to a note' : `${answers.length} times`}`,
    ].filter(Boolean).join(' and ')
    emit('toast', `${names} ${what}`, [{ label: 'Show', run: openList }])
  }
})
onUnmounted(() => {
  window.removeEventListener('scroll', placeSoon)
  window.removeEventListener('resize', placeSoon)
  window.removeEventListener('keydown', keys, true)
  window.removeEventListener('contextmenu', rightClick)
  clearInterval(timer)
  cancelAnimationFrame(frame)
})
defineExpose({ openList, noteAt })
</script>

<template>
  <Teleport to="body">
    <div v-if="loaded && active" class="notes-layer">
      <!-- Pins for the open notes on this page. -->
      <button
        v-for="p in pins" :key="p.note.id" type="button" class="note-pin"
        :class="{ lost: !p.found, mine: p.note.account === me, flash: flash === p.note.id, on: picked?.note.id === p.note.id }"
        :style="{ left: `${p.x}px`, top: `${p.y}px` }"
        :aria-label="`Note from ${who(p.note)}: ${p.note.text}`" :title="p.found ? null : 'What this note pointed at is not on the page now; this is about where it was.'"
        @click="picked = picked?.note.id === p.note.id ? null : p"
      >{{ initial(p.note) }}</button>

      <div class="notes-ui notes-bar" role="toolbar" aria-label="Notes on the app">
        <button type="button" class="notes-count" :aria-label="`All notes, ${open.length} open`" title="All notes" @click="openList">
          <AppIcon name="list" /><b>{{ open.length }}</b><i v-if="unseen.length" class="notes-new" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <!-- Writing a note. -->
    <div v-if="draft" class="notes-ui notes-mark" :style="{ left: `${draft.x}px`, top: `${draft.y}px` }" aria-hidden="true"></div>
    <form v-if="draft" ref="draftBox" class="notes-ui notes-pop" :style="popStyle(draft.x, draft.y, 300, 200)" @submit.prevent="save" @keydown="draftKeys">
      <label for="note-text">What should change here?</label>
      <small v-if="draft.target" class="notes-target">{{ draft.target }}</small>
      <textarea id="note-text" v-model="draft.text" rows="3" maxlength="2000" placeholder="Something missing, confusing or wrong…"></textarea>
      <div class="notes-actions">
        <button type="button" @click="draft = null">Cancel</button>
        <button type="submit" class="primary" :disabled="!draft.text.trim() || saving">{{ saving ? 'Saving…' : 'Save note' }}</button>
      </div>
    </form>

    <!-- A pin's note. -->
    <div v-if="picked" class="notes-ui notes-pop" role="dialog" :aria-label="`Note from ${who(picked.note)}`" :style="popStyle(picked.x, picked.y, 300, 340)">
      <div class="notes-who"><span class="ava">{{ initial(picked.note) }}</span><b>{{ who(picked.note) }}</b><small>{{ when(picked.note.createdAt) }}</small></div>
      <p class="notes-text">{{ picked.note.text }}</p>
      <div v-if="picked.note.replies?.length" class="notes-replies">
              <div v-for="r in picked.note.replies" :key="r.id" class="notes-reply" :class="{ new: isNew(r) }">
                <div class="notes-who"><b>{{ who(r) }}</b><small>{{ when(r.createdAt) }}</small></div>
                <p class="notes-text">{{ r.text }}</p>
              </div>
            </div>
            <form v-if="canChange(picked.note)" class="notes-replyform" @submit.prevent="reply(picked.note)">
              <textarea v-model="replyText[picked.note.id]" rows="1" maxlength="2000" :aria-label="`Reply to ${who(picked.note)}`" :placeholder="picked.note.account === me ? 'Add more…' : 'Ask or answer…'" @keydown="replyKeys($event, picked.note)"></textarea>
              <button type="submit" :disabled="!(replyText[picked.note.id] ?? '').trim() || replying === picked.note.id">{{ replying === picked.note.id ? 'Sending…' : 'Reply' }}</button>
            </form>
      <div class="notes-actions">
        <button type="button" @click="picked = null">Close</button>
        <button v-if="canChange(picked.note)" type="button" class="primary" @click="setStatus(picked.note, 'done')"><AppIcon name="check" />Done</button>
      </div>
    </div>

    <!-- Every note. -->
    <Transition name="fade"><div v-if="listOpen" class="sheet-scrim" @click="listOpen = false"></div></Transition>
    <Transition name="sheet">
      <div v-if="listOpen" class="notes-ui sheet notes-sheet" role="dialog" aria-modal="true" aria-labelledby="notes-title">
        <header class="sheet-head">
          <div class="sheet-titles">
            <h2 id="notes-title">Notes on the app</h2>
            <p>{{ owner ? 'Everything people have pointed out. Reply to ask what they mean, and mark a note done when it is handled.' : 'The notes you left. They are passed on to whoever builds cashew, who may reply here with a question.' }}</p>
          </div>
          <button ref="listClose" type="button" class="sheet-close" aria-label="Close notes" @click="listOpen = false"><AppIcon name="close" /></button>
        </header>
        <div class="settings-tabs">
          <div class="tabs" role="tablist" aria-label="Show">
            <button type="button" role="tab" :class="{ on: listShows === 'open' }" :aria-selected="listShows === 'open'" @click="listShows = 'open'">Open {{ open.length }}</button>
            <button type="button" role="tab" :class="{ on: listShows === 'done' }" :aria-selected="listShows === 'done'" @click="listShows = 'done'">Done {{ doneCount }}</button>
          </div>
        </div>
        <div class="sheet-body">
          <p v-if="!listed.length" class="empty">
            {{ listShows === 'open' ? (settings.notesOn ? 'No open notes. Right-click anything in the app and pick "Add a note here" to leave one.' : 'No open notes.') : 'Nothing marked done yet.' }}
          </p>
          <article v-for="n in listed" :key="n.id" class="note-card">
            <div class="notes-who">
              <span class="ava">{{ initial(n) }}</span><b>{{ who(n) }}</b><span v-if="hasNew(n)" class="notes-newtag">New</span>
              <small>{{ when(n.createdAt) }}, on {{ n.page?.label || 'the app' }}</small>
            </div>
            <small v-if="n.target" class="notes-target">{{ n.target }}</small>
            <p class="notes-text">{{ n.text }}</p>
            <div v-if="n.replies?.length" class="notes-replies">
              <div v-for="r in n.replies" :key="r.id" class="notes-reply" :class="{ new: isNew(r) }">
                <div class="notes-who"><b>{{ who(r) }}</b><small>{{ when(r.createdAt) }}</small></div>
                <p class="notes-text">{{ r.text }}</p>
              </div>
            </div>
            <form v-if="canChange(n)" class="notes-replyform" @submit.prevent="reply(n)">
              <textarea v-model="replyText[n.id]" rows="1" maxlength="2000" :aria-label="`Reply to ${who(n)}`" :placeholder="n.account === me ? 'Add more…' : 'Ask or answer…'" @keydown="replyKeys($event, n)"></textarea>
              <button type="submit" :disabled="!(replyText[n.id] ?? '').trim() || replying === n.id">{{ replying === n.id ? 'Sending…' : 'Reply' }}</button>
            </form>
            <div class="notes-actions">
              <button type="button" @click="show(n)"><AppIcon name="pin" />Show</button>
              <template v-if="canChange(n)">
                <button v-if="n.status === 'open'" type="button" @click="setStatus(n, 'done')"><AppIcon name="check" />Done</button>
                <button v-else type="button" @click="setStatus(n, 'open')"><AppIcon name="undo" />Open again</button>
                <button type="button" class="danger" @click="remove(n)" @blur="confirmDelete = null">
                  <AppIcon name="trash" />{{ confirmDelete === n.id ? 'Delete for good?' : 'Delete' }}
                </button>
              </template>
            </div>
          </article>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
