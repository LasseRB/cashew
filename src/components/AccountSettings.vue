<script setup>
// Your account: name, email and password, kept by the sign-in service (src/auth/).
// A side panel like the payment details; opens from the user menu.
import { nextTick, ref, watch } from 'vue'
import { auth } from '../auth/index.js'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  open: Boolean,
  profile: { type: Object, default: null }, // { email, name, pictureUrl }
})
const emit = defineEmits(['close', 'updated'])

const MIN_PASSWORD = 8
const panel = ref(null)
const closeButton = ref(null)
const name = ref('')
const email = ref('')
const password = ref('')
const pendingEmail = ref(null)
const busy = ref('') // which form is saving
const message = ref({ form: '', text: '', error: false })

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    name.value = props.profile?.name ?? ''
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
const saveName = () => save('name', { name: name.value }, () => 'Saved.')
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
          <h2 id="settings-title">Your account</h2>
          <p>Kept by the sign-in service, not your bank.</p>
        </div>
        <button ref="closeButton" type="button" class="sheet-close" aria-label="Close your account" @click="emit('close')"><AppIcon name="close" /></button>
      </header>
      <div class="sheet-body">
        <form class="settings-form" @submit.prevent="saveName">
          <label for="set-name">Name</label>
          <p class="settings-hint">Shown in the menu in the top right corner.</p>
          <div class="settings-row">
            <input id="set-name" v-model="name" type="text" autocomplete="name" />
            <button :disabled="busy === 'name' || name === (profile?.name ?? '')">{{ busy === 'name' ? 'Saving…' : 'Save' }}</button>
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
      </div>
    </div>
  </Transition>
</template>
