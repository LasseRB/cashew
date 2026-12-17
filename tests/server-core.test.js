import test from 'node:test'
import assert from 'node:assert/strict'
import { noSignIn, person } from '../server/auth/index.js'
import { createApp } from '../server/core.js'
import { memoryStore } from '../server/stores.js'

const APP = 'https://cashew.example'

// A stand-in for Enable Banking that records what was asked.
function fakeClient() {
  const calls = []
  return {
    calls,
    banks: async () => ({ aspsps: [{ name: 'Mock ASPSP', country: 'DK', psu_types: ['personal'] }] }),
    startAuth: async (o) => (calls.push(['auth', o]), { url: 'https://bank.example/login' }),
    createSession: async (code) => (calls.push(['session', code]), {
      session_id: 's1',
      access: { valid_until: '2099-01-01T00:00:00Z' },
      accounts: [{ uid: 'u1', name: 'Me', product: 'Grundkonto', account_id: { iban: 'DK5020001544117544' }, currency: 'DKK' }],
    }),
    deleteSession: async (id) => calls.push(['delete', id]),
    balances: async () => ({ balances: [{ balance_type: 'CLAV', balance_amount: { amount: '100.00' } }] }),
    transactions: async () => [
      { entry_reference: 'a', booking_date: '2026-11-03', credit_debit_indicator: 'DBIT', transaction_amount: { amount: '25.00' }, creditor: { name: 'Shop' } },
    ],
  }
}

// A stand-in sign-in service: the person is named by a test-only header.
// Any adapter with this shape works (server/auth/index.js).
function fakeAuth(people) {
  return { name: 'fake', signIn: true, userOf: async (req) => people[req.headers['x-test-person']] ?? null }
}

function setup(extra = {}) {
  const store = memoryStore()
  const client = fakeClient()
  const handle = createApp({ client, store, appUrl: APP, redirectUrl: `${APP}/api/callback`, auth: noSignIn(), ...extra })
  const call = (method, path, { body = '', as, origin = APP, type = 'application/json' } = {}) => {
    const url = new URL(path, APP)
    return handle({
      method, path: url.pathname, query: url.searchParams, body, ip: '1.2.3.4',
      headers: { origin, 'content-type': type, ...(as ? { 'x-test-person': as } : {}) },
    })
  }
  return { store, client, call }
}
const body = (res) => JSON.parse(res.body)

test('connecting a bank: login link, callback, data, disconnect', async () => {
  const { store, client, call } = setup()
  assert.deepEqual(body(await call('GET', '/api/status')).connected, false)

  const start = await call('POST', '/api/connect', { body: JSON.stringify({ name: 'Mock ASPSP', country: 'DK' }) })
  assert.equal(body(start).url, 'https://bank.example/login')
  const { state, redirectUrl } = client.calls[0][1]
  assert.equal(redirectUrl, `${APP}/api/callback`)
  assert.ok(await store.get(`pending-${state}`))

  const back = await call('GET', `/api/callback?state=${state}&code=c1`)
  assert.equal(back.status, 302)
  assert.equal(back.headers.Location, `${APP}/login?connected=1`)
  assert.equal(await store.get(`pending-${state}`), null) // used once only
  assert.equal((await store.get('session')).accounts[0].name, 'Grundkonto')

  const data = body(await call('GET', '/api/data'))
  assert.equal(data.data.accounts[0].balance, 100)
  assert.equal(data.data.transactions[0].amount, -25)
  assert.ok(await store.get('cache'))

  assert.ok(await store.get('history'))

  await call('POST', '/api/disconnect', { body: '{}' })
  assert.equal(await store.get('session'), null)
  assert.equal(await store.get('cache'), null)
  assert.equal(await store.get('history'), null)
  assert.deepEqual(client.calls.at(-1), ['delete', 's1'])
})

test('a bank that refuses long history is asked for shorter spans', async () => {
  const { client, call, store } = setup()
  await store.set('session', { sessionId: 's1', validUntil: '2099-01-01T00:00:00Z', accounts: [{ uid: 'u1', id: 'DK5020001544117544', name: 'Konto' }] })
  const asked = []
  const short = client.transactions
  client.transactions = async (uid, from, psu) => {
    asked.push(from)
    if (asked.length < 3) throw new Error('Too far back')
    return short(uid, from, psu)
  }
  const res = await call('GET', '/api/data')
  assert.equal(res.status, 200)
  assert.equal(body(res).data.transactions.length, 1)
  assert.equal(asked.length, 3)
  assert.ok(asked[0] < asked[1] && asked[1] < asked[2]) // 24 months, then 12, then 3
})

test('payments the bank no longer gives stay, newer ones come from the bank', async () => {
  const { client, call, store } = setup()
  await store.set('session', { sessionId: 's1', validUntil: '2099-01-01T00:00:00Z', accounts: [{ uid: 'u1', id: 'DK5020001544117544', name: 'Konto' }] })
  const pay = (ref, date, name) => ({ entry_reference: ref, booking_date: date, credit_debit_indicator: 'DBIT', transaction_amount: { amount: '10.00' }, creditor: { name } })
  client.transactions = async () => [pay('old', '2001-07-14', 'KK.MITPAS.DK'), pay('new', '2099-01-02', 'Shop')]
  await call('GET', '/api/data')
  // Later the bank gives less: the old payment is gone and the new one was renamed.
  client.transactions = async () => [pay('new', '2099-01-02', 'Shop renamed')]
  const names = body(await call('GET', '/api/data?refresh=1')).data.transactions.map((t) => t.name)
  assert.deepEqual(names, ['KK.MITPAS.DK', 'Shop renamed'])
})

test('an old saved copy comes back at once, marked stale; refresh fetches the bank', async () => {
  const { client, call, store } = setup()
  await store.set('session', { sessionId: 's1', validUntil: '2099-01-01T00:00:00Z', accounts: [{ uid: 'u1', id: 'DK1', name: 'Konto' }] })
  let fetched = 0
  const balances = client.balances
  client.balances = async (...args) => (fetched++, balances(...args))
  const first = body(await call('GET', '/api/data'))
  assert.ok(!first.stale)
  assert.equal(fetched, 1)
  // Make the saved copy a day old.
  const cache = await store.get('cache')
  await store.set('cache', { ...cache, fetchedAt: new Date(Date.now() - 24 * 3600_000).toISOString() })
  const old = body(await call('GET', '/api/data'))
  assert.equal(old.stale, true)
  assert.equal(fetched, 1) // answered from the copy, no bank call
  const fresh = body(await call('GET', '/api/data?refresh=1'))
  assert.equal(fresh.stale, undefined)
  assert.equal(fetched, 2)
})

test('older connections get the account details once, and keep them', async () => {
  const { client, call, store } = setup()
  await store.set('session', { sessionId: 's1', validUntil: '2099-01-01T00:00:00Z', accounts: [{ uid: 'u1', id: 'DK1', name: 'Konto' }] })
  let asked = 0
  client.details = async () => (asked++, { cash_account_type: 'CACC', product: 'Lønkonto', currency: 'DKK' })
  const data = body(await call('GET', '/api/data')).data
  assert.deepEqual(data.accounts[0].info, { type: 'Current account', product: 'Lønkonto', currency: 'DKK' })
  await call('GET', '/api/data?refresh=1')
  assert.equal(asked, 1)
  assert.equal((await store.get('session')).accounts[0].info.type, 'Current account')
})

test('an unknown or reused callback is refused', async () => {
  const { call } = setup()
  const res = await call('GET', '/api/callback?state=0123456789abcdef0123456789abcdef&code=x')
  assert.match(res.headers.Location, /connect_error=/)
  const odd = await call('GET', '/api/callback?state=../../session&code=x')
  assert.match(odd.headers.Location, /connect_error=/)
})

test('changes are only accepted from the app, as JSON', async () => {
  const { call } = setup()
  assert.equal((await call('POST', '/api/disconnect', { body: '{}', origin: 'https://evil.example' })).status, 403)
  assert.equal((await call('POST', '/api/disconnect', { body: 'x', type: 'text/plain' })).status, 403)
})

test('with sign-in on, nothing but status works until you sign in', async () => {
  const ann = person({ id: 'id-ann', email: 'ann@example.com', name: 'Ann' })
  const { call } = setup({ auth: fakeAuth({ ann }) })
  const out = body(await call('GET', '/api/status'))
  assert.equal(out.auth, 'required')
  assert.equal(out.provider, 'fake')
  assert.equal(out.profile, undefined)
  assert.equal((await call('GET', '/api/data')).status, 401)
  assert.equal((await call('GET', '/api/banks')).status, 401)
  const cb = await call('GET', '/api/callback?state=0123456789abcdef0123456789abcdef&code=x')
  assert.match(cb.headers.Location, /sign%20in|sign\+in/i)
  assert.equal((await call('GET', '/api/banks', { as: 'nobody' })).status, 401)

  const signedIn = body(await call('GET', '/api/status', { as: 'ann' }))
  assert.equal(signedIn.auth, 'ok')
  assert.deepEqual(signedIn.profile, { email: 'ann@example.com', name: 'Ann', firstName: null, lastName: null, pictureUrl: null })
  assert.equal(signedIn.user, 'id-ann') // a new person's data is kept under their sign-in id
  assert.equal((await call('GET', '/api/banks', { as: 'ann' })).status, 200)
})

test('without sign-in (the local server) everyone is the first account', async () => {
  const { call } = setup()
  const out = body(await call('GET', '/api/status'))
  assert.equal(out.auth, 'off')
  assert.equal(out.provider, 'none')
  assert.equal(out.user, '1')
})

test('two people see only their own bank', async () => {
  const one = person({ id: 'id-one', email: 'one@example.com' })
  const two = person({ id: 'id-two', email: 'two@example.com' })
  const { call, client, store } = setup({ auth: fakeAuth({ one, two }) })

  // The second person connects their bank.
  await call('POST', '/api/connect', { as: 'two', body: JSON.stringify({ name: 'Mock ASPSP', country: 'DK' }) })
  const { state } = client.calls.at(-1)[1]
  // Someone else can't finish their login.
  assert.match((await call('GET', `/api/callback?state=${state}&code=c1`, { as: 'one' })).headers.Location, /as%20yourself|as\+yourself/)
  await call('POST', '/api/connect', { as: 'two', body: JSON.stringify({ name: 'Mock ASPSP', country: 'DK' }) })
  const again = client.calls.at(-1)[1].state
  assert.match((await call('GET', `/api/callback?state=${again}&code=c2`, { as: 'two' })).headers.Location, /connected=1/)
  assert.ok(await store.get('uid-two-session'))
  assert.equal(await store.get('uid-one-session'), null)

  assert.equal(body(await call('GET', '/api/status', { as: 'two' })).connected, true)
  assert.equal(body(await call('GET', '/api/status', { as: 'one' })).connected, false)
  assert.equal((await call('GET', '/api/data', { as: 'one' })).status, 409)
  assert.equal((await call('GET', '/api/data', { as: 'two' })).status, 200)
  assert.ok(await store.get('uid-two-cache'))

  await call('POST', '/api/disconnect', { as: 'two', body: '{}' })
  assert.equal(await store.get('uid-two-session'), null)
})

test('people from the password days keep their data when they first sign in', async () => {
  const owner = person({ id: 'id-owner', email: 'Owner@Example.com' })
  const partner = person({ id: 'id-partner', email: 'partner@example.com' })
  const impostor = person({ id: 'id-impostor', email: 'owner@example.com' })
  const people = { owner, partner, impostor }
  const { call, store } = setup({
    auth: fakeAuth(people),
    legacyAccounts: { 'owner@example.com': '1', 'partner@example.com': '2', '': '3' },
  })
  await store.set('session', { sessionId: 's1', validUntil: '2099-01-01T00:00:00Z', accounts: [] })

  const first = body(await call('GET', '/api/status', { as: 'owner' }))
  assert.equal(first.user, '1') // matched by email, any case
  assert.equal(first.connected, true) // the bank connection from before
  assert.equal(body(await call('GET', '/api/status', { as: 'partner' })).user, '2')

  // The link stays, even after the email changes.
  people.owner = { ...owner, email: 'new@example.com' }
  assert.equal(body(await call('GET', '/api/status', { as: 'owner' })).user, '1')
  // An account is only ever taken over once.
  assert.equal(body(await call('GET', '/api/status', { as: 'impostor' })).user, 'id-impostor')
})

test('a sign-in service that fails gives an error, not access', async () => {
  const broken = { name: 'broken', signIn: true, userOf: async () => { throw new Error('down') } }
  const { call } = setup({ auth: broken })
  const res = await call('GET', '/api/banks')
  assert.equal(res.status, 502)
  assert.equal(body(res).part, 'sign-in service')
  assert.equal(body(res).reason, 'down')
})

test('a database that fails while finding your account says so', async () => {
  const person = { id: 'p1', email: 'p@example.com' }
  const auth = { name: 'test', signIn: true, userOf: async () => person }
  const store = { get: async () => { throw new Error('connection refused') }, set: async () => {}, del: async () => {} }
  const { call } = setup({ auth, store })
  const res = await call('GET', '/api/status')
  assert.equal(res.status, 502)
  assert.equal(body(res).part, 'database')
})

test('a setup problem is reported and nothing else runs', async () => {
  const { call } = setup({ problem: 'Missing in Netlify: EB_APP_ID.' })
  assert.equal(body(await call('GET', '/api/status')).problem, 'Missing in Netlify: EB_APP_ID.')
  assert.equal((await call('GET', '/api/banks')).status, 503)
})


test('the waitlist: anyone can sign up, each email once, with one email to the owner', async () => {
  const sent = []
  const notify = { name: 'test', send: async (m) => sent.push(m) }
  // Works without sign-in and without a bank key.
  const { store, call } = setup({ client: null, problem: 'No key', auth: fakeAuth({}), notify })
  const join = (input) => call('POST', '/api/waitlist', { body: JSON.stringify(input) })

  assert.equal((await join({ email: '  Ida@Example.DK ' })).status, 200)
  assert.ok((await store.get('waitlist'))['ida@example.dk'])
  assert.equal(sent.length, 1)
  assert.match(sent[0].subject, /ida@example\.dk/)

  assert.equal((await join({ email: 'ida@example.dk' })).status, 200) // same answer, no second email
  assert.equal(sent.length, 1)

  assert.equal((await join({ email: 'not an email' })).status, 400)
  assert.equal((await join({ email: 'bot@example.dk', website: 'spam' })).status, 200) // the hidden field
  assert.equal((await store.get('waitlist'))['bot@example.dk'], undefined)

  // Only from our own pages.
  assert.equal((await call('POST', '/api/waitlist', { body: '{"email":"x@example.dk"}', origin: 'https://evil.example' })).status, 403)
})

test('the waitlist keeps a sign-up when the email cannot be sent', async () => {
  const notify = { name: 'test', send: async () => { throw new Error('down') } }
  const { store, call } = setup({ notify })
  const quiet = console.error
  console.error = () => {}
  try {
    assert.equal((await call('POST', '/api/waitlist', { body: '{"email":"bo@example.dk"}' })).status, 200)
  } finally {
    console.error = quiet
  }
  assert.ok((await store.get('waitlist'))['bo@example.dk'])
})
