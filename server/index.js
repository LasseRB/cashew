// Local backend between the app and Enable Banking. Run with `npm run server`.
// It listens on this computer only (127.0.0.1) and keeps the private key, the bank
// connection and a short-lived copy of your data in the git-ignored `config/` folder.
// The deployed version runs the same routes as a Netlify Function (see README).
import http from 'node:http'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './core.js'
import { createClient } from './enablebanking.js'
import { fileStore } from './stores.js'

const PORT = 8000
const CONFIG = resolve(dirname(fileURLToPath(import.meta.url)), '../config')

// The key file is named after the application id, as Enable Banking downloads it.
// EB_KEY_FILE and EB_APP_ID override that.
function findKey() {
  const file = process.env.EB_KEY_FILE
    ? resolve(process.env.EB_KEY_FILE)
    : existsSync(CONFIG) && readdirSync(CONFIG).filter((f) => f.endsWith('.pem')).map((f) => join(CONFIG, f))[0]
  if (!file || !existsSync(file)) return null
  return { appId: process.env.EB_APP_ID || basename(file, '.pem'), privateKey: readFileSync(file, 'utf8') }
}
const key = findKey()

// Sign-in is off locally (only this computer can reach the server), unless you set
// APP_PASSWORD and SESSION_SECRET to try it out (and APP_PASSWORD_2 for a second person).
const handle = createApp({
  client: key && createClient(key),
  store: fileStore(CONFIG),
  appUrl: 'http://localhost:5173',
  redirectUrl: `http://localhost:${PORT}/callback`, // registered at Enable Banking
  users: [
    { id: '1', password: process.env.APP_PASSWORD || null, email: process.env.APP_EMAIL || null },
    { id: '2', password: process.env.APP_PASSWORD_2 || null, email: process.env.APP_EMAIL_2 || null },
  ],
  secret: process.env.SESSION_SECRET || null,
  problem: process.env.APP_PASSWORD && !process.env.SESSION_SECRET ? 'Set SESSION_SECRET too when you use APP_PASSWORD.' : null,
})

// Only answer requests meant for this machine (guards against DNS rebinding).
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, 'localhost:5173'])

async function readBody(req) {
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 10_000) return null
  }
  return text
}

const server = http.createServer(async (req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (!ALLOWED_HOSTS.has(req.headers.host)) return reply(403, { error: 'Unknown host' })
  const body = await readBody(req)
  if (body === null) return reply(413, { error: 'Request too large' })
  const url = new URL(req.url, `http://${req.headers.host}`)
  const out = await handle({
    method: req.method,
    path: url.pathname,
    query: url.searchParams,
    headers: req.headers,
    body,
    ip: req.socket.remoteAddress,
  })
  res.writeHead(out.status, out.headers)
  res.end(out.body)
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`cashew backend on http://localhost:${PORT}`)
  console.log(key ? `Enable Banking application ${key.appId}` : 'No key found: put the .pem file from Enable Banking in config/')
})
