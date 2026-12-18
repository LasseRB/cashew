// The backend's routes, shared by the local server (server/index.js) and the
// Netlify Function (netlify/functions/api.mjs). It takes a plain request and
// returns a plain response, so it can run anywhere and be tested without a network.
import { randomBytes } from 'node:crypto'
import { checkChanges, entryKey } from '../src/lib/choiceEntries.js'
import { storeChoices } from './choices.js'
import { cleanNote, cleanReply, storeFeedback } from './feedback.js'
import { noNotify } from './notify.js'
import { cleanEmail, storeWaitlist } from './waitlist.js'
import { accountInfo, accountKey, accountName, keepHistory, statusSummary, toAppData } from './map.js'

const CACHE_HOURS = 6 // banks limit how often data may be fetched, so reuse it for a while
const CACHE_VERSION = 7 // raise when the shape of the data changes, so old copies are fetched again
const CONSENT_DAYS = 90
// Months of history to fetch before the current one, longest first. Some banks give
// less (often only the last 90 days); then the app asks again for the next span.
const HISTORY_MONTHS = [24, 12, 3]
const PENDING_MINUTES = 30 // how long a bank login may take

// options:
//   client       Enable Banking client (server/enablebanking.js), or null when no key is set
//   store        { get, set, del } (server/stores.js)
//   appUrl       where the app is, e.g. https://cashew-bank.netlify.app
//   redirectUrl  where the bank sends you back; must be registered at Enable Banking
//   auth         who is signed in: an auth adapter (server/auth/index.js), e.g.
//                netlifyIdentity() on Netlify or noSignIn() on the local server
//   legacyAccounts  optional { email: '1' | '2' }: links the people from before sign-in
//                moved to `auth` to the data they already have, on their first sign-in
//   timeZone     for "today" and the months fetched
//   problem      a setup problem to report instead of working (e.g. a missing setting)
//   choices      where people's choices in the app are kept (server/choices.js); by
//                default under one key per person in `store`
//   waitlist     where sign-ups from the landing page go (server/waitlist.js); by default
//                under one key in `store`
//   notify       sends an email to whoever runs cashew (server/notify.js); by default nothing
//   feedback     where notes left on the app go (server/feedback.js); by default under one
//                key in `store`
//   owners       emails of the people who run cashew: they see everyone's notes on the app.
//                Without sign-in (local) the one person is an owner.
//
// Each person's bank connection and data live under an account id. The first account,
// '1', keeps the old store keys ('session', 'cache', 'history'); others are prefixed
// ('u2-session'). The app keeps its saved choices per account id too.
export function createApp({ client, store, appUrl, redirectUrl, auth, legacyAccounts = {}, timeZone = 'Europe/Copenhagen', problem = null, choices = null, waitlist = null, notify = noNotify, feedback = null, owners = [] }) {
  if (!auth) throw new Error('createApp needs an auth adapter (server/auth/).')
  const keyFor = (account, name) => (account === '1' ? name : `u${account}-${name}`)
  const choiceStore = choices ?? storeChoices(store, keyFor)
  const waitlistStore = waitlist ?? storeWaitlist(store)
  const notes = feedback ?? storeFeedback(store)
  const ownerEmails = new Set(owners.map((e) => String(e).trim().toLowerCase()).filter(Boolean))
  const legacy = Object.fromEntries(
    Object.entries(legacyAccounts).filter(([email, id]) => email && id).map(([email, id]) => [email.trim().toLowerCase(), String(id)]),
  )

  // The account a signed-in person's data is kept under. Without sign-in that is '1'.
  // Someone whose email matches a legacy account takes it over once (and keeps it,
  // even if their email changes later); everyone else gets their own sign-in id.
  async function accountOf(person) {
    if (!auth.signIn) return '1'
    const link = await store.get(`account-${person.id}`)
    if (link?.account) return link.account
    const old = person.email && legacy[person.email.toLowerCase()]
    if (old && !(await store.get(`account-owner-${old}`))) {
      await store.set(`account-owner-${old}`, { person: person.id, linked: new Date().toISOString() })
      await store.set(`account-${person.id}`, { account: old })
      return old
    }
    return person.id
  }
  // The signed-in person and their account, or null.
  // A failure says which part broke (`part`), so it can be told apart without the logs.
  async function identify(req) {
    let person
    try {
      person = await auth.userOf(req)
    } catch (error) {
      throw Object.assign(error, { part: 'sign-in service' })
    }
    if (!person) return null
    try {
      return { ...person, account: await accountOf(person) }
    } catch (error) {
      throw Object.assign(error, { part: 'database' })
    }
  }
  const profileOf = (who) =>
    who ? { email: who.email, name: who.name, firstName: who.firstName ?? null, lastName: who.lastName ?? null, pictureUrl: who.pictureUrl } : null

  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date()) // YYYY-MM-DD
  function historyStart(months) {
    const [y, m] = today().split('-').map(Number)
    const d = new Date(Date.UTC(y, m - 1 - months, 1))
    return d.toISOString().slice(0, 10)
  }

  async function currentSession(user) {
    const session = await store.get(keyFor(user, 'session'))
    if (!session) return null
    return new Date(session.validUntil) <= new Date() ? { ...session, expired: true } : session
  }

  // Tries each span in HISTORY_MONTHS until the bank accepts one.
  // Returns the payments and the first day asked for.
  async function fetchHistory(uid, psu) {
    for (const [i, months] of HISTORY_MONTHS.entries()) {
      const from = historyStart(months)
      try {
        return { from, transactions: await client.transactions(uid, from, psu) }
      } catch (error) {
        const next = HISTORY_MONTHS[i + 1]
        if (!next) throw error
        console.warn(`${months} months of history refused (${error.message}); fetching ${next} months instead.`)
      }
    }
  }

  // Connections made before account details were kept: ask the bank once per account and
  // save the answer with the connection. A refusal leaves the account without details.
  async function addAccountInfo(user, session, psu) {
    const missing = session.accounts.filter((a) => !a.info)
    if (!missing.length) return
    await Promise.all(
      missing.map(async (a) => {
        try {
          a.info = accountInfo(await client.details(a.uid, psu))
        } catch (error) {
          console.warn(`Account details refused (${error.message}).`)
          a.info = {}
        }
      }),
    )
    const { expired, ...saved } = session
    await store.set(keyFor(user, 'session'), saved)
  }

  // Fetches from the bank and adds older payments saved from earlier downloads
  // (the 'history' store key), then saves the new history.
  async function fetchData(user, session, psu) {
    await addAccountInfo(user, session, psu)
    const since = {}
    const accounts = await Promise.all(
      session.accounts.map(async (a) => {
        const [balances, { from, transactions }] = await Promise.all([
          client.balances(a.uid, psu),
          fetchHistory(a.uid, psu),
        ])
        since[a.id] = from
        // Shows in the server (Netlify Function) log: which statuses the bank sends.
        console.log(`Bank payment statuses for one account: ${JSON.stringify(statusSummary(transactions))}`)
        return { ...a, balances: balances.balances, transactions }
      }),
    )
    const saved = (await store.get(keyFor(user, 'history')))?.accounts
    const { data, history } = keepHistory(toAppData(accounts, today()), saved, since)
    await store.set(keyFor(user, 'history'), { accounts: history })
    return data
  }

  const json = (status, body, headers = {}) => ({ status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }, body: JSON.stringify(body) })
  const redirect = (url, headers = {}) => ({ status: 302, headers: { Location: url, 'Cache-Control': 'no-store', ...headers }, body: '' })
  const backToApp = (params) => `${appUrl}/login?${new URLSearchParams(params)}` // the app; / is the landing page
  const fail = (status, message) => Object.assign(new Error(message), { status })
  const parse = (text) => {
    try {
      return text ? JSON.parse(text) : {}
    } catch {
      throw fail(400, 'That request was not valid.')
    }
  }
  // Every route below runs with req.who: the signed-in person and their account (see handle).
  const userOf = (req) => req.who?.account ?? null

  const routes = {
    // auth: 'ok' signed in, 'required' not signed in, 'off' no sign-in here (local).
    // provider: which sign-in service the app should use (src/auth/).
    'GET /api/status': async (req) => {
      const base = { provider: auth.name }
      if (problem) return { ...base, configured: false, connected: false, problem }
      const state = !auth.signIn ? 'off' : req.who ? 'ok' : 'required'
      if (state === 'required') return { ...base, configured: Boolean(client), connected: false, auth: state }
      if (!client) return { ...base, configured: false, connected: false, auth: state, profile: profileOf(req.who) }
      const user = userOf(req)
      const s = await currentSession(user)
      return {
        ...base,
        configured: true,
        auth: state,
        user,
        profile: profileOf(req.who), // only ever sent to that person themself
        connected: Boolean(s && !s.expired),
        expired: Boolean(s?.expired),
        bank: s?.bank ?? null,
        validUntil: s?.validUntil ?? null,
      }
    },

    'GET /api/banks': async (req) => {
      const country = (req.query.get('country') || 'DK').toUpperCase().slice(0, 2)
      const { aspsps = [] } = await client.banks(country)
      return aspsps
        .filter((b) => !b.psu_types || b.psu_types.includes('personal'))
        .map((b) => ({ name: b.name, country: b.country, logo: b.logo, beta: Boolean(b.beta), maxConsentSeconds: b.maximum_consent_validity }))
    },

    'POST /api/connect': async (req) => {
      const { name, country, maxConsentSeconds } = parse(req.body)
      if (typeof name !== 'string' || typeof country !== 'string') throw fail(400, 'Pick a bank first.')
      const seconds = Math.min(CONSENT_DAYS * 86400, Number(maxConsentSeconds) || Infinity)
      const validUntil = new Date(Date.now() + seconds * 1000).toISOString()
      const state = randomBytes(16).toString('hex')
      const bank = { name, country }
      await store.set(`pending-${state}`, { bank, created: Date.now(), user: userOf(req) })
      const { url } = await client.startAuth({ bank, state, redirectUrl, validUntil })
      return { url }
    },

    // The bank sends the browser here after you approve (or cancel) access.
    'GET /api/callback': async (req) => {
      const state = req.query.get('state') ?? ''
      const attempt = /^[0-9a-f]{32}$/.test(state) ? await store.get(`pending-${state}`) : null
      if (attempt) await store.del(`pending-${state}`)
      if (req.query.get('error')) {
        const why = req.query.get('error_description') || req.query.get('error')
        return redirect(backToApp({ connect_error: `The bank did not give access: ${why}` }))
      }
      if (!attempt || Date.now() - attempt.created > PENDING_MINUTES * 60000) {
        return redirect(backToApp({ connect_error: 'That login link was old or unknown. Please try again.' }))
      }
      const code = req.query.get('code')
      if (!code) return redirect(backToApp({ connect_error: 'The bank sent you back without a code.' }))
      // The connection belongs to whoever started it, and they must be the one signed in.
      const user = attempt.user ?? '1'
      if (userOf(req) !== user) return redirect(backToApp({ connect_error: 'Please connect your bank while signed in as yourself.' }))
      try {
        const s = await client.createSession(code)
        await store.set(keyFor(user, 'session'), {
          sessionId: s.session_id,
          bank: attempt.bank,
          validUntil: s.access?.valid_until,
          accounts: (s.accounts ?? []).map((a) => ({ uid: a.uid, id: accountKey(a), name: accountName(a), iban: a.account_id?.iban, currency: a.currency, info: accountInfo(a) })),
        })
        await store.del(keyFor(user, 'cache'))
        return redirect(backToApp({ connected: '1' }))
      } catch (error) {
        console.error('Could not create session:', error.message, error.detail ?? '')
        return redirect(backToApp({ connect_error: `Could not finish connecting: ${error.message}` }))
      }
    },

    'GET /api/data': async (req) => {
      const user = userOf(req)
      const session = await currentSession(user)
      if (!session || session.expired) throw fail(409, 'Not connected to a bank.')
      const cache = await store.get(keyFor(user, 'cache'))
      const usable = cache?.version === CACHE_VERSION
      const fresh = usable && Date.now() - new Date(cache.fetchedAt) < CACHE_HOURS * 3600_000
      // The saved copy comes back at once, even when old (`stale`), so the app opens
      // fast; the app then asks again with refresh=1 to get new payments behind it.
      if (usable && req.query.get('refresh') !== '1') return { ...cache, stale: !fresh }
      const data = await fetchData(user, session, { ip: req.ip, userAgent: req.headers['user-agent'] })
      const result = {
        data,
        bank: session.bank,
        currencies: [...new Set(session.accounts.map((a) => a.currency).filter(Boolean))],
        fetchedAt: new Date().toISOString(),
        version: CACHE_VERSION,
      }
      await store.set(keyFor(user, 'cache'), result)
      return result
    },

    // Your choices in the app (sorting, notes, names, colours …), shared by your devices.
    // They stay when you disconnect the bank. See src/lib/choiceEntries.js.
    'GET /api/choices': async (req) => ({ entries: await choiceStore.list(userOf(req)) }),
    'POST /api/choices': async (req) => {
      const { changes } = parse(req.body)
      const wrong = checkChanges(changes)
      if (wrong) throw fail(400, wrong)
      // The same choice twice in one request: the last one counts.
      const latest = new Map(changes.map((c) => [entryKey(c.field, c.item), c]))
      await choiceStore.apply(userOf(req), [...latest.values()])
      return { saved: latest.size }
    },

    // The waitlist on the landing page. Anyone may sign up, signed in or not, and the answer
    // is the same whether or not the email was on the list already.
    'POST /api/waitlist': async (req) => {
      const input = parse(req.body)
      if (input.website) return { ok: true } // a field people can't see: only bots fill it in
      const email = cleanEmail(input.email)
      if (!email) throw fail(400, 'Skriv en e-mailadresse, der ser rigtig ud.')
      if (await waitlistStore.add(email)) {
        const when = new Date().toLocaleString('en-GB', { timeZone, dateStyle: 'long', timeStyle: 'short' })
        try {
          await notify.send({
            subject: `New on the cashew waitlist: ${email}`,
            text: `${email} joined the waitlist on ${when}.\n\nEveryone on the list is in the waitlist table in Supabase.`,
          })
        } catch (error) {
          console.error('Could not send the waitlist email:', error.message) // the sign-up is saved all the same
        }
      }
      return { ok: true }
    },

    // Notes on the app (server/feedback.js). Owners see and handle everyone's; others their own.
    'GET /api/feedback': async (req) => {
      const owner = isOwner(req.who)
      const all = await notes.list()
      return { owner, me: userOf(req), notes: owner ? all : all.filter((n) => n.account === userOf(req)) }
    },
    'POST /api/feedback': async (req) => {
      const { note, error } = cleanNote(parse(req.body))
      if (error) throw fail(400, error)
      const who = req.who
      const saved = {
        id: randomBytes(8).toString('hex'),
        account: userOf(req),
        author: authorOf(who),
        ...note,
        createdAt: new Date().toISOString(),
        status: 'open',
        doneAt: null,
        replies: [],
      }
      await notes.add(saved)
      return { note: saved }
    },
    'POST /api/feedback/status': async (req) => {
      const { id, status } = parse(req.body)
      if (!['open', 'done'].includes(status)) throw fail(400, 'That is not a status a note can have.')
      await mayChange(req, id)
      return { note: await notes.update(id, { status, doneAt: status === 'done' ? new Date().toISOString() : null }) }
    },
    // A reply on a note, from its writer or an owner: a question back, or an answer to one.
    'POST /api/feedback/reply': async (req) => {
      const input = parse(req.body)
      const note = await mayChange(req, input.id)
      const { text, error } = cleanReply(input)
      if (error) throw fail(400, error)
      if ((note.replies ?? []).length >= 100) throw fail(400, 'This note has too many replies. Start a new note.')
      const reply = { id: randomBytes(8).toString('hex'), account: userOf(req), author: authorOf(req.who), text, createdAt: new Date().toISOString() }
      return { note: await notes.update(note.id, { replies: [...(note.replies ?? []), reply] }) }
    },
    'POST /api/feedback/delete': async (req) => {
      const { id } = parse(req.body)
      await mayChange(req, id)
      await notes.remove(id)
      return { deleted: id }
    },

    'POST /api/disconnect': async (req) => {
      const user = userOf(req)
      const session = await store.get(keyFor(user, 'session'))
      if (session?.sessionId) await client.deleteSession(session.sessionId).catch((e) => console.warn('Could not end session:', e.message))
      await store.del(keyFor(user, 'session'))
      await store.del(keyFor(user, 'cache'))
      await store.del(keyFor(user, 'history'))
      return { connected: false }
    },
  }
  function isOwner(who) {
    if (!auth.signIn) return true
    return Boolean(who?.email && ownerEmails.has(who.email.toLowerCase()))
  }
  const authorOf = (who) => ({ name: who.firstName || who.name || (who.email ? who.email.split('@')[0] : null), email: who.email })
  // Only the note's author and the owners may mark it done, reply or delete it.
  async function mayChange(req, id) {
    const note = typeof id === 'string' ? (await notes.list()).find((n) => n.id === id) : null
    if (!note) throw fail(404, 'That note is gone.')
    if (!isOwner(req.who) && note.account !== userOf(req)) throw fail(403, 'Only the person who wrote it can change that note.')
    return note
  }
  routes['GET /callback'] = routes['GET /api/callback'] // the address registered for local use

  const open = new Set(['GET /api/status'])
  const anyone = new Set(['POST /api/waitlist']) // works without sign-in, a bank key or the sign-in service
  const noBankNeeded = new Set([...open, 'GET /api/choices', 'POST /api/choices', 'GET /api/feedback', 'POST /api/feedback', 'POST /api/feedback/status', 'POST /api/feedback/reply', 'POST /api/feedback/delete'])

  // req: { method, path, query: URLSearchParams, headers: { lower-case name: value }, body: string, ip }
  return async function handle(req) {
    const name = `${req.method} ${req.path}`
    const route = routes[name]
    if (!route) return json(404, { error: 'Not found' })
    // Changes only from the app itself, as JSON (a form on another site cannot send that).
    if (req.method === 'POST') {
      const origin = req.headers.origin
      if ((origin && origin !== appUrl) || !String(req.headers['content-type'] ?? '').startsWith('application/json')) {
        return json(403, { error: 'Not allowed' })
      }
    }
    if (anyone.has(name)) return run(name, route, req)
    if (problem && name !== 'GET /api/status') return json(503, { error: problem })
    if (!problem) {
      try {
        req = { ...req, who: await identify(req) }
      } catch (error) {
        console.error(`Could not check who is signed in (${error.part ?? 'unknown'}):`, error.message)
        return json(502, {
          error: 'Could not check your sign-in. Try again in a moment.',
          part: error.part ?? 'unknown', // which step failed, for finding the cause
          reason: String(error.message ?? '').slice(0, 300),
        })
      }
    }
    if (!open.has(name) && !req.who) {
      if (name.endsWith('/callback')) return redirect(backToApp({ connect_error: 'Please sign in, then connect your bank again.' }))
      return json(401, { error: 'Please sign in.', login: true })
    }
    if (!client && !noBankNeeded.has(name)) return json(503, { error: 'No Enable Banking key is set up on the server.' })
    return run(name, route, req)
  }

  async function run(name, route, req) {
    try {
      const result = await route(req)
      return result && typeof result.status === 'number' && 'body' in result ? result : json(200, result)
    } catch (error) {
      const status = error.status && error.status < 500 && error.status !== 401 ? error.status : 502
      if (status >= 500) console.error(`${name}:`, error.message, error.detail ?? '')
      return json(status, { error: error.message })
    }
  }
}
