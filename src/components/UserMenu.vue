<script setup>
// Your picture in the top right corner (from the sign-in service, else Gravatar by your
// email) with a menu: who is signed in, light or dark, your account, the bank connection, app settings, and signing out. After ReUI's c-dropdown-menu-15 (the account menu).
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { useAppSettings } from '../composables/useAppSettings.js'

const props = defineProps({
  profile: { type: Object, default: null }, // { email, name, pictureUrl } from the sign-in service
  auth: { type: String, default: null }, // 'ok' signed in, 'off' sign-in is off (local)
  demo: Boolean,
})
const emit = defineEmits(['sign-out', 'leave-demo', 'settings'])
const email = computed(() => props.profile?.email ?? null)

// Gravatar looks a picture up by the SHA-256 of the email, trimmed and in lower case.
// d=404: no picture set gives an error, and the letter (or the outline) shows instead.
const picture = ref(null)
const broken = ref(false)
watch(
  () => [props.profile?.pictureUrl, email.value],
  async ([own, email]) => {
    picture.value = own ?? null
    broken.value = false
    if (own || !email || !crypto.subtle) return
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()))
    const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
    picture.value = `https://gravatar.com/avatar/${hash}?s=96&d=404`
  },
  { immediate: true },
)
const letter = computed(() => (props.profile?.name || email.value)?.trim()[0]?.toUpperCase() ?? null)

const title = computed(() => (props.demo ? 'Demo data' : props.auth === 'off' ? 'On this computer' : props.profile?.name || 'Signed in'))
const subtitle = computed(() => {
  if (props.demo) return 'Made up, not your bank'
  if (email.value) return email.value
  return props.auth === 'off' ? 'Sign-in is off here' : 'No email set'
})

// Light, dark or your system's; the menu stays open so you can see the change.
const settings = useAppSettings()
const THEMES = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'Same as your device', icon: 'monitor' },
]

const open = ref(false)
const pos = ref({ top: 48, right: 16 })
const trigger = ref(null)
const popup = ref(null)
const items = () => [...(popup.value?.querySelectorAll('[role="menuitem"], [role="menuitemradio"]') ?? [])]

async function setOpen(value) {
  open.value = value
  if (!value) return
  const box = trigger.value.getBoundingClientRect()
  pos.value = { top: box.bottom + 12, right: Math.max(8, window.innerWidth - box.right) }
  await nextTick()
  items()[0]?.focus()
}
function close(focusTrigger = true) {
  open.value = false
  if (focusTrigger) trigger.value?.focus()
}
function onMenuKey(e) {
  const list = items()
  const i = list.indexOf(document.activeElement)
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key]
  if (to === undefined || !list.length) return
  e.preventDefault()
  list[(to + list.length) % list.length].focus()
}
function choose(event, arg) {
  close()
  emit(event, arg)
}
const onKey = (e) => e.key === 'Escape' && open.value && close()
const onPointer = (e) => {
  if (open.value && !popup.value?.contains(e.target) && !trigger.value.contains(e.target)) close(false)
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
  <div class="usermenu">
    <button
      ref="trigger" type="button" class="usertrigger" aria-haspopup="menu" :aria-expanded="open"
      :aria-label="`Account menu (${subtitle})`" :title="subtitle" @click="setOpen(!open)"
    >
      <span class="useravatar">
        <img v-if="picture && !broken" :src="picture" alt="" referrerpolicy="no-referrer" @error="broken = true" />
        <span v-else-if="letter">{{ letter }}</span>
        <AppIcon v-else name="user" />
      </span>
    </button>
    <div
      v-if="open" ref="popup" class="userpop" role="menu" aria-label="Account"
      :style="{ top: `${pos.top}px`, right: `${pos.right}px` }" @keydown="onMenuKey"
    >
      <div class="userlabel">
        <span>{{ title }}</span>
        <small>{{ subtitle }}</small>
      </div>
      <div class="usersep" role="separator"></div>
      <div class="usertheme" role="group" aria-label="Theme">
        <span>Theme</span>
        <div class="themeseg">
          <button
            v-for="t in THEMES" :key="t.value" type="button" role="menuitemradio" :aria-checked="settings.theme === t.value"
            :aria-label="t.label" :title="t.label" @click="settings.theme = t.value"
          ><AppIcon :name="t.icon" /></button>
        </div>
      </div>
      <template v-if="auth === 'ok' || auth === 'off' || demo">
        <div class="usersep" role="separator"></div>
        <button v-if="demo" type="button" role="menuitem" class="useritem" @click="choose('leave-demo')">
          <span>Leave the demo</span><AppIcon name="logout" />
        </button>
        <template v-else>
          <button v-if="auth === 'ok'" type="button" role="menuitem" class="useritem" @click="choose('settings', 'account')">
            <span>Your account</span><AppIcon name="user" />
          </button>
          <button type="button" role="menuitem" class="useritem" @click="choose('settings', 'bank')">
            <span>Bank connection</span><AppIcon name="bank" />
          </button>
          <button type="button" role="menuitem" class="useritem" @click="choose('settings', 'app')">
            <span>App settings</span><AppIcon name="sliders" />
          </button>
          <button v-if="auth === 'ok'" type="button" role="menuitem" class="useritem danger" @click="choose('sign-out')">
            <span>Sign out</span><AppIcon name="logout" />
          </button>
        </template>
      </template>
    </div>
  </div>
</template>
