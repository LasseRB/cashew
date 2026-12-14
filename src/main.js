import { createApp } from 'vue'
import '@fontsource-variable/inter' // served with the app, so no request goes to Google
import '@fontsource-variable/jetbrains-mono' // for account numbers
import App from './App.vue'
import { useAppSettings } from './composables/useAppSettings.js'
import './styles.css'

useAppSettings() // puts your light or dark choice on the page before it shows
createApp(App).mount('#app')
