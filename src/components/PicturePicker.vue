<script setup>
// The picture window: choosing a payee's round picture (opened from a payment's details).
// Search about 3,500 logos from Dashboard Icons (src/lib/iconSearch.js) and shop logos on
// Logo.dev (src/lib/logoDev.js, when it is set up), pick one of the
// app's own logos, upload your own picture (a person, a shop), use the letters, or go back
// to our guess. It shows by every payment with the same name (src/lib/pictures.js).
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { iconUrl, searchIcons, suggestIcons } from '../lib/iconSearch.js'
import { LOGO_DEV_KEY, guessSite, logoDevUrl, searchSite, siteLabel } from '../lib/logoDev.js'
import { BRAND_CHOICES } from '../lib/logos.js'
import { logoUrl } from '../lib/logoUrls.js'
import { shrinkImage, shrinkLogo } from '../lib/shrinkImage.js'
import AppAvatar from './AppAvatar.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({ name: { type: String, required: true } })
const emit = defineEmits(['pick', 'close'])
const pictureFor = inject('payee-picture', () => null)
const current = computed(() => pictureFor(props.name))

const dialog = ref(null)
const searchBox = ref(null)
onMounted(async () => {
  dialog.value.showModal()
  await nextTick()
  searchBox.value?.focus()
})
// Closing it puts you back on the round picture you opened it from.
onBeforeUnmount(() => dialog.value?.open && dialog.value.close())

// The list of icons is only fetched when the window opens (about 35 KB).
const index = shallowRef(null)
const indexProblem = ref(false)
import('../data/dashboard-icons.json')
  .then((m) => (index.value = m.default))
  .catch(() => (indexProblem.value = true))

const query = ref('')
const LIMIT = 60
const results = computed(() => (query.value.trim() ? searchIcons(index.value, query.value, LIMIT + 1) : []))
const suggested = computed(() => suggestIcons(index.value, props.name))
const label = (icon) => icon.replace(/-/g, ' ')

const file = ref(null)
const problem = ref('')
const busy = ref('') // what is being made small: 'upload' or an icon's name
async function make(what, work) {
  problem.value = ''
  busy.value = what
  try {
    emit('pick', await work())
  } catch (err) {
    problem.value = err.message
  } finally {
    busy.value = ''
  }
}
function upload(e) {
  const chosen = e.target.files?.[0]
  e.target.value = ''
  if (chosen) make('upload', async () => ({ image: await shrinkImage(chosen) }))
}
const pickIcon = (icon) => make(icon, async () => ({ icon, image: await shrinkLogo(iconUrl(icon)) }))

// Logo.dev: one logo for what you typed (a name or a web address), or a guess from the
// payee's name before you type. One Logo.dev has no logo for is left out.
const missing = ref(new Set())
const site = computed(() => {
  if (!LOGO_DEV_KEY) return null
  const s = query.value.trim() ? searchSite(query.value) : guessSite(props.name)
  return s && !missing.value.has(s) ? s : null
})
const siteUrl = (s, size = 64) => logoDevUrl(s, { size })
const noLogo = (s) => (missing.value = new Set(missing.value).add(s))
// Kept small like the others; if the browser may not read the logo, the address is kept instead.
const pickSite = (s) =>
  make(s, async () => {
    try {
      return { site: s, image: await shrinkLogo(siteUrl(s, 96)) }
    } catch {
      return { site: s }
    }
  })
// Clicking the dimmed backdrop (outside the window) closes it.
const onClick = (e) => e.target === dialog.value && emit('close')
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog" class="picker" aria-labelledby="picker-title" @cancel.prevent="emit('close')" @click="onClick"
    >
      <div class="picker-box">
        <header class="picker-head">
          <AppAvatar :name="name" brand />
          <div>
            <h2 id="picker-title">Picture for “{{ name }}”</h2>
            <p class="help">Shows by every payment with this name.</p>
          </div>
          <button type="button" class="sheet-close" aria-label="Close picture window" @click="emit('close')"><AppIcon name="close" /></button>
        </header>

        <div class="picker-own">
          <button type="button" :disabled="!!busy" @click="file.click()"><AppIcon name="plus" />{{ busy === 'upload' ? 'Making it small…' : 'Upload your own picture' }}</button>
          <button v-if="!current?.letters" type="button" @click="emit('pick', { letters: true })">Use letters</button>
          <button v-if="current?.chosen" type="button" @click="emit('pick', null)"><AppIcon name="undo" />Back to our guess</button>
          <input ref="file" type="file" accept="image/*" hidden @change="upload" />
        </div>
        <p v-if="problem" class="goal-problem" role="alert">{{ problem }}</p>

        <label class="picker-search">
          <span class="sr-only">Search logos</span>
          <AppIcon name="search" />
          <input ref="searchBox" v-model="query" type="search" placeholder="Search logos, like Netflix or IKEA" autocomplete="off" />
        </label>

        <div class="picker-scroll">
          <template v-if="query.trim()">
            <template v-if="site">
              <h3>From Logo.dev</h3>
              <div class="picker-logos" role="list">
              <button
                v-if="site" :key="site" type="button" role="listitem" :disabled="!!busy"
                :class="{ on: current?.site === site, busy: busy === site }" :aria-pressed="current?.site === site" :title="`${siteLabel(site)} (Logo.dev)`"
                @click="pickSite(site)"
              >
                <span class="ava logo"><img :src="siteUrl(site)" alt="" @error="noLogo(site)" /></span>
                <small>{{ siteLabel(site) }}</small>
              </button>
              </div>
            </template>
            <p v-if="indexProblem" class="help">The logo list could not be loaded. Check your internet connection.</p>
            <p v-else-if="!index" class="help">Loading logos…</p>
            <p v-else-if="!results.length && !site" class="help">No logo found for “{{ query.trim() }}”. Try a shorter word, or upload your own picture.</p>
            <template v-else-if="results.length">
              <h3>{{ results.length > LIMIT ? `First ${LIMIT} logos` : `${results.length} ${results.length === 1 ? 'logo' : 'logos'}` }}</h3>
              <div class="picker-logos" role="list">
                <button
                  v-for="r in results.slice(0, LIMIT)" :key="r.name" type="button" role="listitem" :disabled="!!busy"
                  :class="{ on: current?.icon === r.name, busy: busy === r.name }" :aria-pressed="current?.icon === r.name" :title="label(r.name)"
                  @click="pickIcon(r.name)"
                >
                  <span class="ava logo"><img :src="iconUrl(r.name)" alt="" loading="lazy" /></span>
                  <small>{{ label(r.name) }}</small>
                </button>
              </div>
            </template>
          </template>

          <template v-else>
            <template v-if="suggested.length || site">
              <h3>Might be this one</h3>
              <div class="picker-logos" role="list">
              <button
                v-if="site" :key="site" type="button" role="listitem" :disabled="!!busy"
                :class="{ on: current?.site === site, busy: busy === site }" :aria-pressed="current?.site === site" :title="`${siteLabel(site)} (Logo.dev)`"
                @click="pickSite(site)"
              >
                <span class="ava logo"><img :src="siteUrl(site)" alt="" @error="noLogo(site)" /></span>
                <small>{{ siteLabel(site) }}</small>
              </button>
                <button
                  v-for="r in suggested" :key="r.name" type="button" role="listitem" :disabled="!!busy"
                  :class="{ on: current?.icon === r.name, busy: busy === r.name }" :aria-pressed="current?.icon === r.name" :title="label(r.name)"
                  @click="pickIcon(r.name)"
                >
                  <span class="ava logo"><img :src="iconUrl(r.name)" alt="" loading="lazy" /></span>
                  <small>{{ label(r.name) }}</small>
                </button>
              </div>
            </template>
            <h3>Popular services</h3>
            <div class="picker-logos" role="list">
              <button
                v-for="b in BRAND_CHOICES" :key="b.logo" type="button" role="listitem" :disabled="!!busy"
                :class="{ on: current?.logo === b.logo }" :aria-pressed="current?.logo === b.logo" :title="b.label"
                @click="emit('pick', { logo: b.logo })"
              >
                <span class="ava logo"><img :src="logoUrl(b.logo)" alt="" /></span>
                <small>{{ b.label }}</small>
              </button>
            </div>
          </template>
        </div>

        <p class="picker-credit">
          A picture you upload is cut to a small square and kept with your other choices, so your other devices show it too.
          Logos found by search come from <a href="https://dashboardicons.com" target="_blank" rel="noopener noreferrer">Dashboard Icons</a>
          <template v-if="LOGO_DEV_KEY"> and <a href="https://logo.dev" target="_blank" rel="noopener noreferrer">Logo.dev</a></template>
          and belong to their companies.
        </p>
      </div>
    </dialog>
  </Teleport>
</template>
