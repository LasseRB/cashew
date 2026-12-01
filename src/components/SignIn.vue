<script setup>
import { ref } from 'vue'
import { signIn } from '../data/source.js'

const emit = defineEmits(['signed-in', 'demo'])

const password = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  if (!password.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await signIn(password.value)
    password.value = ''
    emit('signed-in')
  } catch (e) {
    error.value = e.message
  }
  busy.value = false
}
</script>

<template>
  <div class="connect signin">
    <strong class="brand">cashew</strong>
    <h1>Sign in</h1>
    <p class="lead">Your bank overview is private. Sign in with the password for this cashew.</p>
    <form class="panel signin-form" @submit.prevent="submit">
      <label for="pw">Password</label>
      <input id="pw" v-model="password" type="password" autocomplete="current-password" required :aria-invalid="Boolean(error)" aria-describedby="pw-error" />
      <p v-if="error" id="pw-error" class="signin-error" role="alert">{{ error }}</p>
      <button class="primary" :disabled="busy || !password">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
    </form>
    <p class="demo">
      Just looking? <button class="link" @click="$emit('demo')">Use made-up demo data</button>
    </p>
    <p class="legal"><a href="/privacy.html">Privacy policy</a> · <a href="/terms.html">Terms of service</a></p>
  </div>
</template>
