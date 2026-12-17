import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The landing page (public/landing/) at / and the app at /login, as Netlify serves them
// (netlify.toml). Vite on its own would serve the app at /.
const landingPage = () => {
  const rewrite = (req, _res, next) => {
    if (/^\/(\?|#|$)/.test(req.url)) req.url = req.url.replace(/^\//, '/landing/index.html')
    else if (/^\/login\/?(\?|#|$)/.test(req.url)) req.url = req.url.replace(/^\/login\/?/, '/index.html')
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
