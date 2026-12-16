import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The landing page (public/landing/) at /landing/, as Netlify serves it. Vite on its own
// only serves public files by their full name and sends /landing/ to the app.
const landingPage = () => {
  const rewrite = (req, _res, next) => {
    if (/^\/landing\/?(\?|$)/.test(req.url)) req.url = req.url.replace(/^\/landing\/?/, '/landing/index.html')
    next()
  }
  return {
    name: 'landing-page',
    configureServer(server) {
      server.middlewares.use(rewrite)
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite)
    },
  }
}

export default defineConfig({
  plugins: [vue(), landingPage()],
  server: {
    // The bank sends you back to localhost:5173, so never move to another port.
    port: 5173,
    strictPort: true,
    // The local backend (npm run server) answers /api.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
