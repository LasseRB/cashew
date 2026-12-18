<script setup>
// Settings: a side panel like the payment details; opens from the user menu on one of its tabs.
// "Your account": name, email and password, kept by the sign-in service (src/auth/).
// "Bank connection": where the payments come from, your cards (the `bank` slot), getting new
// ones, and disconnecting.
// "App settings": how cashew behaves, kept in this browser (useAppSettings).
import { computed, nextTick, ref, watch } from 'vue'
import { auth } from '../auth/index.js'
import AppIcon from './AppIcon.vue'
import { useAppSettings } from '../composables/useAppSettings.js'
import { LOGO_DEV_KEY } from '../lib/logoDev.js'

const props = defineProps({
  open: Boolean,
  tab: { type: String, default: 'account' }, // 'account', 'bank' or 'app'
  account: Boolean, // signed in, so there is an account to change
  profile: { type: Object, default: null }, // { email, name, pictureUrl }
  bank: { type: Object, default: null },
  fetchedAt: { type: String, default: null },
  currencies: { type: Array, default: () => [] },
})
const emit = defineEmits(['close', 'updated', 'refresh', 'disconnect'])

const shown = ref('account')
const tabs = computed(() => [
  ...(props.account ? [{ id: 'account', label: 'Your account' }] : []),
  { id: 'bank', label: 'Bank connection' },
  { id: 'app', label: 'App settings' },
])
const appSettings = useAppSettings()
const updated = computed(() =>
  props.fetchedAt
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(props.fetchedAt))
    : 'not yet',
)
const otherCurrency = computed(() => props.currencies.filter((c) => c !== 'DKK'))

const MIN_PASSWORD = 8
const panel = ref(null)
const closeButton = ref(null)
const firstName = ref('')
const lastName = ref('')
const email = ref('')
const password = ref('')
const pendingEmail = ref(null)
const busy = ref('') // which form is saving
const message = ref({ form: '', text: '', error: false })

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    shown.value = props.tab === 'account' && !props.account ? 'bank' : props.tab
    // Names saved before first and last were kept apart start in "First name" to fix up.
    const p = props.profile
    firstName.value = p?.firstName ?? (p?.lastName ? '' : p?.name ?? '')
    lastName.value = p?.lastName ?? ''
    email.value = props.profile?.email ?? ''
    password.value = ''
    message.value = { form: '', text: '', error: false }
    pendingEmail.value = null
    await nextTick()
    closeButton.value?.focus()
    // The service may know more than the backend said (an email change waiting).
    auth().currentUser().then((u) => {
      if (u) pendingEmail.value = u.pendingEmail
    }).catch(() => {})
  },
)

async function save(form, changes, done) {
  busy.value = form
  message.value = { form: '', text: '', error: false }
  try {
    const user = await auth().updateUser(changes)
    emit('updated', user)
    message.value = { form, text: done(user), error: false }
  } catch (e) {
    message.value = { form, text: e.message, error: true }
  }
  busy.value = ''
}
const nameUnchanged = () =>
  firstName.value.trim() === (props.profile?.firstName ?? '') && lastName.value.trim() === (props.profile?.lastName ?? '')
const saveName = () => save('name', { firstName: firstName.value, lastName: lastName.value }, () => 'Saved.')
function saveEmail() {
  const next = email.value.trim()
  if (!next || next.toLowerCase() === (props.profile?.email ?? '').toLowerCase()) return
  save('email', { email: next }, (user) => {
    pendingEmail.value = user?.pendingEmail ?? next
    return `We sent a link to ${next}. Your email changes when you open it.`
  })
}
function savePassword() {
  if (password.value.length < MIN_PASSWORD) {
    message.value = { form: 'password', text: `Please use at least ${MIN_PASSWORD} characters.`, error: true }
    return
  }
  save('password', { password: password.value }, () => {
    password.value = ''
    return 'Your password is changed.'
  })
}

function onKey(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    emit('close')
  }
  if (e.key !== 'Tab' || !panel.value) return
  const items = [...panel.value.querySelectorAll('button:not([disabled]), input, a[href]')]
  if (e.shiftKey && document.activeElement === items[0]) {
    e.preventDefault()
    items.at(-1).focus()
  } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
    e.preventDefault()
    items[0].focus()
  }
}
</script>

<template>
  <Transition name="fade"><div v-if="open" class="sheet-scrim" @click="emit('close')"></div></Transition>
  <Transition name="sheet">
    <div v-if="open" ref="panel" class="sheet settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" @keydown="onKey">
      <header class="sheet-head">
        <div class="sheet-titles">
          <h2 id="settings-title">Settings</h2>
          <p v-if="shown === 'account'">Kept by the sign-in service, not your bank.</p>
          <p v-else-if="shown === 'bank'">Where cashew gets your payments from.</p>
          <p v-else>How cashew works for you. Kept in this browser.</p>
        </div>
        <button ref="closeButton" type="button" class="sheet-close" aria-label="Close settings" @click="emit('close')"><AppIcon name="close" /></button>
      </header>
      <div v-if="tabs.length > 1" class="settings-tabs">
        <div class="tabs" role="tablist" aria-label="Settings">
          <button
            v-for="t in tabs" :id="`settings-tab-${t.id}`" :key="t.id" type="button" role="tab"
            :class="{ on: shown === t.id }" :aria-selected="shown === t.id" aria-controls="settings-panel" @click="shown = t.id"
          >{{ t.label }}</button>
        </div>
      </div>
      <div id="settings-panel" class="sheet-body" :role="tabs.length > 1 ? 'tabpanel' : null" :aria-labelledby="tabs.length > 1 ? `settings-tab-${shown}` : null">
        <template v-if="shown === 'bank'">
          <section class="settings-form" aria-labelledby="bank-name">
            <span id="bank-name" class="settings-label">{{ bank?.name ?? 'Your bank' }}</span>
            <p class="settings-hint">Last updated {{ updated }}. cashew can only read your payments; it cannot move money.</p>
            <p v-if="otherCurrency.length" class="settings-hint">
              Your bank reports {{ otherCurrency.join(' and ') }}, but amounts are shown as kr.
            </p>
          </section>
          <slot name="bank" />
          <section class="settings-form">
            <span class="settings-label">Get new payments</span>
            <p class="settings-hint">Asks your bank for anything new since the last update.</p>
            <div class="settings-row end">
              <button type="button" @click="emit('refresh')">Get new payments</button>
            </div>
          </section>
          <section class="settings-form">
            <span class="settings-label">Disconnect</span>
            <p class="settings-hint">cashew stops reading your accounts until you connect again. Your categories and notes stay.</p>
            <div class="settings-row end">
              <button type="button" class="danger" @click="emit('disconnect')">Disconnect</button>
            </div>
          </section>
        </template>
        <template v-else-if="shown === 'app'">
          <section class="settings-form" aria-labelledby="app-latest">
            <span id="app-latest" class="settings-label">Latest</span>
            <label class="settings-check">
              <input v-model="appSettings.keepUnsorted" type="checkbox" />
              <span>
                <strong>Keep payments that need a category</strong>
                <small>
                  Normally "Since last login" forgets everything at your next login. With this on, payments
                  that still need a category stay there until you sort them or mark them as seen (the ✓ on each payment).
                  Turning it off lets them go at your next login.
                </small>
              </span>
            </label>
          </section>
          <section v-if="LOGO_DEV_KEY" class="settings-form" aria-labelledby="app-logos">
            <span id="app-logos" class="settings-label">Pictures</span>
            <label class="settings-check">
              <input v-model="appSettings.shopLogos" type="checkbox" />
              <span>
                <strong>Find shop logos</strong>
                <small>
                  For shops cashew has no logo for, look up the shop's logo on
                  <a href="https://logo.dev" target="_blank" rel="noopener noreferrer">Logo.dev</a> by the name your bank
                  gives it. Logo.dev sees the shop names, never amounts or your account. Turned off, those shops show letters,
                  unless you pick a picture yourself.
                </small>
              </span>
            </label>
          </section>
          <section class="settings-form" aria-labelledby="app-notes">
            <span id="app-notes" class="settings-label">Feedback</span>
            <label class="settings-check">
              <input v-model="appSettings.notesOn" type="checkbox" />
              <span>
                <strong>Notes on the app</strong>
                <small>
                  Right-click anything in the app and pick "Add a note here" to write
                  what is missing, confusing or wrong. Your notes are passed on to whoever builds cashew, and the
                  button in the bottom right corner lists them.
                </small>
              </span>
            </label>
          </section>
        </template>
        <template v-else>
        <form class="settings-form" @submit.prevent="saveName">
          <span class="settings-label">Name</span>
          <p class="settings-hint">We greet you by your first name. Your whole name shows in the menu in the top right corner.</p>
          <div class="name-pair">
            <span>
              <label for="set-first">First name</label>
              <input id="set-first" v-model="firstName" type="text" autocomplete="given-name" />
            </span>
            <span>
              <label for="set-last">Last name</label>
              <input id="set-last" v-model="lastName" type="text" autocomplete="family-name" />
            </span>
          </div>
          <div class="settings-row end">
            <button :disabled="busy === 'name' || nameUnchanged()">{{ busy === 'name' ? 'Saving…' : 'Save' }}</button>
          </div>
          <p v-if="message.form === 'name'" :class="message.error ? 'signin-error' : 'settings-ok'" :role="message.error ? 'alert' : 'status'">{{ message.text }}</p>
        </form>

        <form class="settings-form" @submit.prevent="saveEmail">
          <label for="set-email">Email</label>
          <p class="settings-hint">You sign in with it. Your picture comes from <a href="https://gravatar.com" target="_blank" rel="noopener">Gravatar</a> by this email.</p>
          <div class="settings-row">
            <input id="set-email" v-model="email" type="email" autocomplete="email" />
            <button :disabled="busy === 'email' || !email.trim() || email.trim().toLowerCase() === (profile?.email ?? '').toLowerCase()">
              {{ busy === 'email' ? 'Saving…' : 'Change' }}
            </button>
          </div>
          <p v-if="message.form === 'email'" :class="message.error ? 'signin-error' : 'settings-ok'" :role="message.error ? 'alert' : 'status'">{{ message.text }}</p>
          <p v-else-if="pendingEmail" class="settings-hint">Waiting for you to confirm {{ pendingEmail }}: open the link we emailed.</p>
        </form>

        <form class="settings-form" @submit.prevent="savePassword">
          <label for="set-pw">New password</label>
          <p class="settings-hint">At least {{ MIN_PASSWORD }} characters.</p>
          <div class="settings-row">
            <input id="set-pw" v-model="password" type="password" autocomplete="new-password" />
            <button :disabled="busy === 'password' || !password">{{ busy === 'password' ? 'Saving…' : 'Change' }}</button>
          </div>
          <p v-if="message.form === 'password'" :class="message.error ? 'signin-error' : 'settings-ok'" :role="message.error ? 'alert' : 'status'">{{ message.text }}</p>
        </form>
        </template>
      </div>
    </div>
  </Transition>
</template>
