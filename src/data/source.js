// The one place the app gets its data: your bank through the local backend
// (npm run server), or made-up demo data. See README for the shape.
import { loadAuth } from '../auth/index.js'
import { createDemoData } from './demo.js'

// Storage keys keep the app's old name (lebank), so saved choices survive the rename.
const CHOICE = 'lebank-source' // 'demo' when you chose to look at demo data
// On this computer the backend is started by hand; on the web it should always answer.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname)
const OFFLINE = LOCAL
  ? 'The bank connection is not running. Start it with "npm run server" and try again.'
  : 'The server is not answering. Try again in a moment.'

function remember(value) {
  try {
    if (value) localStorage.setItem(CHOICE, value)
    else localStorage.removeItem(CHOICE)
  } catch {
    // Storage blocked: the choice just won't be remembered.
  }
}
function remembered() {
  try {
    return localStorage.getItem(CHOICE)
  } catch {
    return null
  }
}

export async function api(path, options = {}) {
  let res
  try {
    res = await fetch(`/api${path}`, { ...options, headers: { 'Content-Type': 'application/json' } })
  } catch {
    throw Object.assign(new Error(OFFLINE), { offline: true })
  }
  const body = await res.json().catch(() => null)
  // With the backend stopped, the dev server answers with an empty error.
  if (!body) throw Object.assign(new Error(OFFLINE), { offline: true })
  // `part` and `reason` come with a failed sign-in check: shown so the cause can be found.
  const details = body.part ? ` (Details: ${body.part}: ${body.reason || 'no reason given'})` : ''
  if (!res.ok) throw Object.assign(new Error((body.error || 'Something went wrong.') + details), { status: res.status, login: Boolean(body.login) })
  return body
}

// What the bank sent back after logging in, read once and removed from the address bar.
function takeReturnMessage() {
  const params = new URLSearchParams(location.search)
  const problem = params.get('connect_error')
  const connected = params.has('connected')
  if (problem || connected) history.replaceState(null, '', location.pathname)
  return { problem, connected }
}

// Returns { status: 'ready', source, data, ... }, { status: 'connect', problem, ... }
// or { status: 'login', mode?, token?, problem? } (mode: 'invite' or 'recovery' from an email link).
export async function loadData({ refresh = false } = {}) {
  const back = takeReturnMessage()
  if (back.connected) remember(null)
  if (back.problem) return { status: 'connect', problem: back.problem, configured: true }
  if (remembered() === 'demo') return { status: 'ready', source: 'demo', data: createDemoData() }

  let status
  try {
    status = await api('/status')
  } catch (error) {
    return { status: 'connect', problem: error.message, offline: true }
  }
  // The sign-in service the backend uses (src/auth/), and any link from one of its emails.
  let auth
  try {
    auth = await loadAuth(status.provider)
  } catch (error) {
    return { status: 'connect', problem: error.message }
  }
  const link = await auth.handleLink()
  if (link?.kind === 'invite' || link?.kind === 'recovery') return { status: 'login', mode: link.kind, token: link.token ?? null, email: link.user?.email ?? null }
  if (link?.kind === 'error' && status.auth === 'required') return { status: 'login', problem: link.message }
  if (link && link.kind !== 'error') {
    try {
      status = await api('/status') // signed in by the link
    } catch (error) {
      return { status: 'connect', problem: error.message, offline: true }
    }
  }
  if (status.auth === 'required') return { status: 'login' }
  if (status.problem || !status.configured) {
    return {
      status: 'connect',
      problem:
        status.problem ??
        (LOCAL
          ? 'The backend found no Enable Banking key. Put the .pem file in the config folder and restart it.'
          : 'The server has no Enable Banking key set up yet.'),
    }
  }
  if (!status.connected) {
    return {
      status: 'connect',
      configured: true,
      auth: status.auth,
      problem: status.expired ? 'Your bank connection has ended. Connect again to see new payments.' : null,
    }
  }
  try {
    const result = await api(`/data${refresh ? '?refresh=1' : ''}`)
    return { status: 'ready', source: 'live', auth: status.auth, user: status.user ?? '1', profile: status.profile ?? null, ...result }
  } catch (error) {
    if (error.login) return { status: 'login' }
    return { status: 'connect', configured: true, connected: true, bank: status.bank, problem: error.message }
  }
}

export function chooseDemo() {
  remember('demo')
}
export function chooseBank() {
  remember(null)
}

export const listBanks = (country) => api(`/banks?country=${encodeURIComponent(country)}`)

// Sends you to your bank's own login page. The bank then sends you back here.
export async function connectBank(bank) {
  const { url } = await api('/connect', { method: 'POST', body: JSON.stringify(bank) })
  location.assign(url)
}

// New payments from the bank, asked for after the app opened with an older saved copy
// (`stale` from loadData). Takes a little while; the app stays usable meanwhile.
export const fetchNewData = () => api('/data?refresh=1')

export const disconnect = () => api('/disconnect', { method: 'POST', body: '{}' })
