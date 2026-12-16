<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { dayLabel, kr, signed } from '../lib/format.js'
import AccountLabel from './AccountLabel.vue'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'
import CategorySelect from './CategorySelect.vue'
import PayMethod from './PayMethod.vue'
import PicturePicker from './PicturePicker.vue'

// A side panel with one payment's details and your note on it. Opens from the
// payment list; J and K (or the buttons) step to the next and previous payment.
const props = defineProps({
  payment: { type: Object, default: null },
  account: { type: Object, default: null }, // the payment's account: name and number
  accountName: { type: Function, required: true }, // short label for other accounts
  options: { type: Array, default: () => [] }, // categories this payment can have
  categoryColor: { type: Function, required: true }, // name -> colour, for the picker
  note: { type: String, default: '' },
  related: { type: Object, default: null }, // { count, total, others } with the same name
  hasPrev: Boolean,
  hasNext: Boolean,
  saved: Boolean, // saved for later (the Saved page)
})
const emit = defineEmits(['close', 'step', 'open', 'categorise', 'set-note', 'save', 'unsave', 'set-picture'])
// Choosing the payee's picture (PicturePicker.vue), opened from the round picture.
const picking = ref(false)
watch(() => props.payment?.name, () => (picking.value = false))
function pick(value) {
  emit('set-picture', props.payment.name, value)
  picking.value = false
}

const panel = ref(null)
const closeButton = ref(null)

const fullDate = computed(() =>
  props.payment
    ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(`${props.payment.date}T12:00:00Z`))
    : '',
)
const direction = computed(() => (props.payment?.amount < 0 ? 'out' : 'in'))

// The note saves itself shortly after you stop typing, and when you move on.
const draft = ref('')
const saved = ref(true)
let timer = null
let draftFor = null
function flush() {
  clearTimeout(timer)
  if (draftFor && !saved.value) emit('set-note', draftFor, draft.value)
  saved.value = true
}
function typed() {
  saved.value = false
  clearTimeout(timer)
  timer = setTimeout(flush, 400)
}

watch(
  () => props.payment?.id,
  async (id, previous) => {
    flush()
    draftFor = id ?? null
    draft.value = props.note
    if (id && !previous) {
      await nextTick()
      closeButton.value?.focus()
    }
  },
)
onUnmounted(flush)

function close() {
  flush()
  emit('close')
}
function onKey(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    return close()
  }
  const typing = e.target.closest('textarea, input, select, .csel')
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 'j' && props.hasNext) emit('step', 1)
  if (e.key === 'k' && props.hasPrev) emit('step', -1)
}
// Keep Tab inside the panel while it is open.
function trap(e) {
  if (e.key !== 'Tab' || !panel.value) return
  const items = [...panel.value.querySelectorAll('button:not([disabled]), select, textarea, a[href]')]
  const first = items[0]
  const last = items.at(-1)
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}
</script>

<template>
  <Transition name="fade"><div v-if="payment" class="sheet-scrim" @click="close"></div></Transition>
  <Transition name="sheet">
    <!-- Not an <aside>: the app styles <aside> as the category drawer. -->
    <div
      v-if="payment" ref="panel" class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"
      @keydown="onKey($event); trap($event)"
    >
      <header class="sheet-head">
        <button type="button" class="ava-pick" :aria-expanded="picking" :aria-label="`Change the picture for ${payment.name}`" title="Change picture" @click="picking = !picking">
          <AppAvatar :name="payment.name" brand /><span class="ava-pen"><AppIcon name="pencil" /></span>
        </button>
        <div class="sheet-titles">
          <h2 id="sheet-title">{{ payment.name }}</h2>
          <p>{{ direction === 'out' ? 'Money out' : 'Money in' }}{{ payment.planned ? ' · planned' : payment.pending ? ' · pending' : '' }}</p>
        </div>
        <button
          type="button" class="sheet-close sheet-save" :class="{ on: saved }" :aria-pressed="saved"
          :title="saved ? 'Saved for later. Click to remove from saved' : 'Save for later'" :aria-label="saved ? 'Remove from saved' : 'Save for later'"
          @click="emit(saved ? 'unsave' : 'save', payment.id)"
        ><AppIcon name="bookmark" /></button>
        <button ref="closeButton" type="button" class="sheet-close" aria-label="Close details" @click="close"><AppIcon name="close" /></button>
      </header>

      <div class="sheet-body">
        <PicturePicker v-if="picking" :name="payment.name" @pick="pick" @close="picking = false" />
        <div class="sheet-amount" :class="{ in: !payment.transferTo && payment.amount > 0 }">{{ signed(payment.amount) }}</div>
        <p v-if="payment.planned" class="sheet-pending">Planned: your bank will send this on {{ fullDate }}.</p>
        <p v-else-if="payment.pending" class="sheet-pending">The bank has not finished this payment yet, so it can still change.</p>

        <dl class="facts">
          <div><dt>Date</dt><dd>{{ fullDate }}</dd></div>
          <div>
            <dt>Account</dt>
            <dd>{{ account?.name ?? accountName(payment.account) }}<small v-if="account?.number" class="acctno">{{ account.number }}</small></dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>
              <template v-if="payment.transferTo">
                Moved {{ payment.amount < 0 ? 'to' : 'from' }} <AccountLabel :label="accountName(payment.transferTo)" />.
                <small class="facts-hint">Your own money, so it is not counted as spending or income.</small>
              </template>
              <CategorySelect
                v-else :value="payment.category" :options="options" :color-of="categoryColor" size="md"
                label="Category" @change="emit('categorise', payment.id, $event)"
              />
            </dd>
          </div>
          <div v-if="payment.method">
            <dt>Paid with</dt>
            <dd><PayMethod :method="payment.method" named /></dd>
          </div>
          <div v-if="payment.bankText">
            <dt>Bank's text</dt>
            <dd class="facts-raw">{{ payment.bankText }}</dd>
          </div>
        </dl>

        <section class="sheet-note">
          <label for="sheet-note">Note</label>
          <textarea id="sheet-note" v-model="draft" rows="4" maxlength="2000" placeholder="What was it for? Anything to remember?" @input="typed"></textarea>
          <small aria-live="polite">{{ saved ? (draft.trim() ? 'Saved in this browser.' : 'Only you can see notes. They are saved in this browser.') : 'Saving…' }}</small>
        </section>

        <section v-if="related && related.count > 1" class="sheet-related" aria-labelledby="sheet-related">
          <h3 id="sheet-related">Same name</h3>
          <p>{{ related.count }} payments in these months, <span class="num">{{ kr(related.total) }}</span> in total.</p>
          <ul>
            <li v-for="o in related.others" :key="o.id">
              <button type="button" @click="emit('open', o.id)">
                <span>{{ dayLabel(o.date) }}<small> · <AccountLabel :label="accountName(o.account)" /></small></span>
                <span class="num">{{ signed(o.amount) }}</span>
              </button>
            </li>
          </ul>
        </section>
      </div>

      <footer class="sheet-foot">
        <button type="button" :disabled="!hasPrev" @click="emit('step', -1)"><kbd>K</kbd> Previous</button>
        <button type="button" :disabled="!hasNext" @click="emit('step', 1)">Next <kbd>J</kbd></button>
      </footer>
    </div>
  </Transition>
</template>
