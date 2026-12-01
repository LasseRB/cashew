// Small local backend between the app and Enable Banking. Run with `npm run server`.
// It listens on this computer only (127.0.0.1) and keeps the private key, the bank
// connection and a short-lived copy of your data in the git-ignored `config/` folder.
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from './enablebanking.js'
import { accountKey, accountName, toAppData } from './map.js'

const PORT = 8000
const APP_URL = 'http://localhost:5173'
const REDIRECT_URL = `http://localhost:${PORT}/callback` // must be registered at Enable Banking
const CONFIG = resolve(dirname(fileURLToPath(import.meta.url)), '../config')
const SESSION_FILE = join(CONFIG, 'session.json')
const CACHE_FILE = join(CONFIG, 'cache.json')
const CACHE_HOURS = 6 // banks limit how often data may be fetched, so reuse it for a while
const CONSENT_DAYS = 90

// --- Settings ---------------------------------------------------------------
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
const client = key && createClient(key)

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 })

const localDate = (d = new Date()) => d.toLocaleDateString('sv-SE') // YYYY-MM-DD in local time
function historyStart() {
  // The current month and the three before it: enough for the app's "expected" guesses.
  const d = new Date()
  return localDate(new Date(d.getFullYear(), d.getMonth() - 3, 1))
}

function currentSession() {
  const session = readJson(SESSION_FILE)
  if (!session) return null
  if (new Date(session.validUntil) <= new Date()) return { ...session, expired: true }
  return session
}

// Login attempts waiting for the bank to send the user back (state -> bank).
const pending = new Map()

// --- Bank data --------------------------------------------------------------
async function fetchData(session, psu) {
  const accounts = await Promise.all(
    session.accounts.map(async (a) => {
      const [balances, transactions] = await Promise.all([
        client.balances(a.uid, psu),
        client.transactions(a.uid, historyStart(), psu),
      ])
      return { ...a, balances: balances.balances, transactions }
    }),
  )
  return toAppData(accounts, localDate())
}

// --- HTTP -------------------------------------------------------------------
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, 'localhost:5173'])

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}
function redirect(res, url) {
  res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' })
  res.end()
}
async function readBody(req) {
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 10_000) throw Object.assign(new Error('Request too large'), { status: 413 })
  }
  return text ? JSON.parse(text) : {}
}
const backToApp = (params) => `${APP_URL}/?${new URLSearchParams(params)}`
const psuOf = (req) => ({ ip: req.socket.remoteAddress, userAgent: req.headers['user-agent'] })

const routes = {
  'GET /api/status': async () => {
    if (!key) return { configured: false, connected: false }
    const s = currentSession()
    return {
      configured: true,
      connected: Boolean(s && !s.expired),
      expired: Boolean(s?.expired),
      bank: s?.bank ?? null,
      validUntil: s?.validUntil ?? null,
    }
  },

  'GET /api/banks': async (req, url) => {
    const country = (url.searchParams.get('country') || 'DK').toUpperCase().slice(0, 2)
    const { aspsps = [] } = await client.banks(country)
    return aspsps
      .filter((b) => !b.psu_types || b.psu_types.includes('personal'))
      .map((b) => ({ name: b.name, country: b.country, logo: b.logo, beta: Boolean(b.beta), maxConsentSeconds: b.maximum_consent_validity }))
  },

  'POST /api/connect': async (req) => {
    const { name, country, maxConsentSeconds } = await readBody(req)
    if (typeof name !== 'string' || typeof country !== 'string') {
      throw Object.assign(new Error('Pick a bank first.'), { status: 400 })
    }
    const seconds = Math.min(CONSENT_DAYS * 86400, Number(maxConsentSeconds) || Infinity)
    const validUntil = new Date(Date.now() + seconds * 1000).toISOString()
    const state = randomBytes(16).toString('hex')
    const bank = { name, country }
    pending.set(state, { bank, created: Date.now() })
    const { url } = await client.startAuth({ bank, state, redirectUrl: REDIRECT_URL, validUntil })
    return { url }
  },

  // The bank sends the browser here after you approve (or cancel) access.
  'GET /callback': async (req, url, res) => {
    const state = url.searchParams.get('state')
    const attempt = pending.get(state)
    pending.delete(state)
    if (url.searchParams.get('error')) {
      const why = url.searchParams.get('error_description') || url.searchParams.get('error')
      return redirect(res, backToApp({ connect_error: `The bank did not give access: ${why}` }))
    }
    if (!attempt || Date.now() - attempt.created > 30 * 60_000) {
      return redirect(res, backToApp({ connect_error: 'That login link was old or unknown. Please try again.' }))
    }
    const code = url.searchParams.get('code')
    if (!code) return redirect(res, backToApp({ connect_error: 'The bank sent you back without a code.' }))
    try {
      const s = await client.createSession(code)
      writeJson(SESSION_FILE, {
        sessionId: s.session_id,
        bank: attempt.bank,
        validUntil: s.access?.valid_until,
        accounts: (s.accounts ?? []).map((a) => ({
          uid: a.uid,
          id: accountKey(a),
          name: accountName(a),
          iban: a.account_id?.iban,
          currency: a.currency,
        })),
      })
      rmSync(CACHE_FILE, { force: true })
      redirect(res, backToApp({ connected: '1' }))
    } catch (error) {
      console.error('Could not create session:', error.message, error.detail ?? '')
      redirect(res, backToApp({ connect_error: `Could not finish connecting: ${error.message}` }))
    }
  },

  'GET /api/data': async (req, url) => {
    const session = currentSession()
    if (!session || session.expired) {
      throw Object.assign(new Error('Not connected to a bank.'), { status: 409 })
    }
    const cache = readJson(CACHE_FILE)
    const fresh = cache && Date.now() - new Date(cache.fetchedAt) < CACHE_HOURS * 3600_000
    if (fresh && url.searchParams.get('refresh') !== '1') return cache
    const data = await fetchData(session, psuOf(req))
    const result = {
      data,
      bank: session.bank,
      currencies: [...new Set(session.accounts.map((a) => a.currency).filter(Boolean))],
      fetchedAt: new Date().toISOString(),
    }
    writeJson(CACHE_FILE, result)
    return result
  },

  'POST /api/disconnect': async () => {
    const session = readJson(SESSION_FILE)
    if (session?.sessionId) {
      await client.deleteSession(session.sessionId).catch((e) => console.warn('Could not end session:', e.message))
    }
    rmSync(SESSION_FILE, { force: true })
    rmSync(CACHE_FILE, { force: true })
    return { connected: false }
  },
}

const server = http.createServer(async (req, res) => {
  // Only answer requests meant for this machine (guards against DNS rebinding),
  // and only accept changes from the app itself.
  if (!ALLOWED_HOSTS.has(req.headers.host)) return send(res, 403, { error: 'Unknown host' })
  if (req.method === 'POST') {
    const origin = req.headers.origin
    if ((origin && origin !== APP_URL) || !req.headers['content-type']?.startsWith('application/json')) {
      return send(res, 403, { error: 'Not allowed' })
    }
  }
  const url = new URL(req.url, `http://${req.headers.host}`)
  const route = routes[`${req.method} ${url.pathname}`]
  if (!route) return send(res, 404, { error: 'Not found' })
  if (!client && url.pathname !== '/api/status') {
    return send(res, 503, { error: 'No Enable Banking key found in config/.' })
  }
  try {
    const result = await route(req, url, res)
    if (!res.headersSent) send(res, 200, result)
  } catch (error) {
    const status = error.status && error.status < 500 && error.status !== 401 ? error.status : 502
    console.error(`${req.method} ${url.pathname}:`, error.message, error.detail ?? '')
    if (!res.headersSent) send(res, status, { error: error.message })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`cashew backend on http://localhost:${PORT}`)
  console.log(key ? `Enable Banking application ${key.appId}` : 'No key found: put the .pem file from Enable Banking in config/')
})
