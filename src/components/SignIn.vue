<script setup>
// Signing in, making an account, and the screens that links in sign-in emails lead to
// (choosing a password after an invite, or a new one after "Forgot your password?").
// Works with whichever sign-in service the backend uses (src/auth/).
import { computed, onMounted, ref } from 'vue'
import { auth } from '../auth/index.js'
import WarpBackground from './WarpBackground.vue'

// Blue, light purple and faded pink for the moving background
const WARP_COLORS = ['#2f4bd6', '#8a9cf4', '#c9b8f6', '#f2c4d6', '#fbe4ec']

const props = defineProps({
  // 'sign-in' (default), or from an email link: 'invite' (choose a password) or
  // 'recovery' (choose a new one; already signed in by the link)
  mode: { type: String, default: 'sign-in' },
  token: { type: String, default: null }, // the invite's token
  email: { type: String, default: null },
  problem: { type: String, default: null },
})
const emit = defineEmits(['signed-in', 'demo'])

const MIN_PASSWORD = 8
const view = ref(props.mode) // also 'sign-up', 'forgot'
const email = ref(props.email ?? '')
const password = ref('')
const firstName = ref('')
const lastName = ref('')
const error = ref(props.problem ?? '')
const sent = ref('') // a message after an email was sent
const busy = ref(false)
const canSignUp = ref(false)
const remember = ref(auth().remembers?.() ?? true)

onMounted(async () => {
  canSignUp.value = await auth().canSignUp()
})

const text = computed(
  () =>
    ({
      'sign-in': { title: 'Sign in', lead: 'Your bank overview is private. Sign in with your email and password.', button: 'Sign in', busy: 'Signing in…' },
      'sign-up': { title: 'Make an account', lead: 'You will get an email to confirm the address before you can sign in.', button: 'Make account', busy: 'Making your account…' },
      forgot: { title: 'Forgot your password?', lead: 'We will email you a link to choose a new one.', button: 'Send the link', busy: 'Sending…' },
      invite: { title: 'Welcome to cashew', lead: 'You were invited. Choose a password to finish making your account.', button: 'Save password', busy: 'Saving…' },
      recovery: { title: 'Choose a new password', lead: 'You opened the link from the email. Pick a new password to sign in with.', button: 'Save new password', busy: 'Saving…' },
    })[view.value],
)
const needsEmail = computed(() => ['sign-in', 'sign-up', 'forgot'].includes(view.value))
const needsPassword = computed(() => view.value !== 'forgot')
const newPassword = computed(() => ['sign-up', 'invite', 'recovery'].includes(view.value))

function go(to) {
  view.value = to
  error.value = ''
  sent.value = ''
  password.value = ''
}

async function submit() {
  if (busy.value) return
  if (newPassword.value && password.value.length < MIN_PASSWORD) {
    error.value = `Please use at least ${MIN_PASSWORD} characters.`
    return
  }
  busy.value = true
  error.value = ''
  sent.value = ''
  const a = auth()
  try {
    if (view.value === 'sign-in') {
      await a.signIn(email.value, password.value, { remember: remember.value })
      return done()
    }
    if (view.value === 'sign-up') {
      const { confirm } = await a.signUp(email.value, password.value, { firstName: firstName.value, lastName: lastName.value })
      if (!confirm) return done()
      go('sign-in')
      sent.value = `We sent an email to ${email.value}. Open the link in it, then sign in here.`
    } else if (view.value === 'forgot') {
      await a.requestPasswordReset(email.value)
      sent.value = `If ${email.value} has an account, an email with a link is on its way.`
    } else if (view.value === 'invite') {
      await a.acceptInvite(props.token, password.value)
      return done()
    } else if (view.value === 'recovery') {
      await a.updateUser({ password: password.value })
      return done()
    }
  } catch (e) {
    error.value = e.message
  }
  busy.value = false
}
function done() {
  password.value = ''
  busy.value = false
  emit('signed-in')
}
</script>

<template>
  <div class="auth">
    <div class="auth-main">
    <div class="auth-inner signin">
    <strong class="auth-brand"><span class="auth-mark" aria-hidden="true" />cashew</strong>
    <h1>{{ text.title }}</h1>
    <p class="lead">{{ text.lead }}</p>
    <p v-if="sent" class="panel signin-sent" role="status">{{ sent }}</p>
    <form class="panel signin-form" novalidate @submit.prevent="submit">
      <template v-if="view === 'sign-up'">
        <div class="name-pair">
          <span>
            <label for="si-first">First name <small>(optional)</small></label>
            <input id="si-first" v-model="firstName" type="text" autocomplete="given-name" />
          </span>
          <span>
            <label for="si-last">Last name <small>(optional)</small></label>
            <input id="si-last" v-model="lastName" type="text" autocomplete="family-name" />
          </span>
        </div>
      </template>
      <template v-if="needsEmail">
        <label for="si-email">Email</label>
        <input id="si-email" v-model="email" type="email" autocomplete="email" required :aria-invalid="Boolean(error)" />
      </template>
      <p v-else-if="email" class="signin-who">For {{ email }}</p>
      <template v-if="needsPassword">
        <label for="si-pw">{{ newPassword ? (view === 'recovery' ? 'New password' : 'Choose a password') : 'Password' }}</label>
        <input
          id="si-pw" v-model="password" type="password" required :minlength="newPassword ? MIN_PASSWORD : undefined"
          :autocomplete="newPassword ? 'new-password' : 'current-password'" :aria-invalid="Boolean(error)" aria-describedby="si-error si-hint"
        />
        <small v-if="newPassword" id="si-hint" class="signin-hint">At least {{ MIN_PASSWORD }} characters.</small>
      </template>
      <label v-if="view === 'sign-in'" class="signin-remember">
        <input v-model="remember" type="checkbox" />
        <span>Remember me <small>(untick on a shared computer)</small></span>
      </label>
      <p v-if="error" id="si-error" class="signin-error" role="alert">{{ error }}</p>
      <button class="primary" :disabled="busy || (needsEmail && !email) || (needsPassword && !password)">{{ busy ? text.busy : text.button }}</button>
      <div v-if="needsEmail" class="signin-links">
        <button v-if="view === 'sign-in'" type="button" class="link" @click="go('forgot')">Forgot your password?</button>
        <button v-else type="button" class="link" @click="go('sign-in')">Back to sign in</button>
      </div>
    </form>
    <p v-if="view === 'sign-in' && canSignUp" class="demo">
      New here? <button class="link" @click="go('sign-up')">Make an account</button>
    </p>
    <p v-if="needsEmail" class="demo">
      Just looking? <button class="link" @click="$emit('demo')">Use made-up demo data</button>
    </p>
    <p class="legal"><a href="/privacy.html">Privacy policy</a> <a href="/terms.html">Terms of service</a></p>
    </div>
    </div>
    <section class="auth-art">
      <WarpBackground :colors="WARP_COLORS" :scale="0.8" :octaves="4" :swirl="0.35" :contrast="1.25" :speed="0.3" />
      <div class="auth-art-text">
        <p class="auth-quote">See where your money goes, in plain words.</p>
        <ul>
          <li>Every payment sorted for you</li>
          <li>What is coming up this month</li>
          <li>Only you can see it</li>
        </ul>
      </div>
    </section>
  </div>
</template>
