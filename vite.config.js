import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    // The bank sends you back to localhost:5173, so never move to another port.
    port: 5173,
    strictPort: true,
    // The local backend (npm run server) answers /api.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
