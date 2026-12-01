import { createApp } from 'vue'
import '@fontsource-variable/inter' // served with the app, so no request goes to Google
import App from './App.vue'
import './styles.css'

createApp(App).mount('#app')
