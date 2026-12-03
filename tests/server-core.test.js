import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { makeToken, readCookie, tokenUser, tokenValid } from '../server/auth.js'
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

function setup(extra = {}) {
  const store = memoryStore()
  const client = fakeClient()
  const handle = createApp({ client, store, appUrl: APP, redirectUrl: `${APP}/api/callback`, ...extra })
  const call = (method, path, { body = '', cookie, origin = APP, type = 'application/json' } = {}) => {
    const url = new URL(path, APP)
    return handle({
      method, path: url.pathname, query: url.searchParams, body, ip: '1.2.3.4',
      headers: { origin, 'content-type': type, ...(cookie ? { cookie } : {}) },
    })
  }
  return { store, client, call }
}
const body = (res) => JSON.parse(res.body)
const cookieOf = (res) => readCookie(res.headers['Set-Cookie'])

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
  assert.equal(back.headers.Location, `${APP}/?connected=1`)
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

test('with a password, nothing but status and sign-in works until you sign in', async () => {
  const { call } = setup({ password: 'correct horse battery', secret: 's'.repeat(40) })
  assert.equal(body(await call('GET', '/api/status')).auth, 'required')
  assert.equal((await call('GET', '/api/data')).status, 401)
  assert.equal((await call('GET', '/api/banks')).status, 401)
  const cb = await call('GET', '/api/callback?state=0123456789abcdef0123456789abcdef&code=x')
  assert.match(cb.headers.Location, /sign%20in|sign\+in/i)

  assert.equal((await call('POST', '/api/login', { body: JSON.stringify({ password: 'wrong' }) })).status, 401)
  const ok = await call('POST', '/api/login', { body: JSON.stringify({ password: 'correct horse battery' }) })
  assert.equal(ok.status, 200)
  assert.match(ok.headers['Set-Cookie'], /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/)
  const cookie = `cashew_session=${cookieOf(ok)}`
  assert.equal(body(await call('GET', '/api/status', { cookie })).auth, 'ok')
  assert.equal((await call('GET', '/api/banks', { cookie })).status, 200)

  const forged = `cashew_session=${makeToken('other secret')}`
  assert.equal((await call('GET', '/api/banks', { cookie: forged })).status, 401)
  const out = await call('POST', '/api/logout', { body: '{}', cookie })
  assert.match(out.headers['Set-Cookie'], /Max-Age=0/)
})

test('two people sign in with their own passwords and see only their own bank', async () => {
  const users = [{ id: '1', password: 'first person password', email: 'one@example.com' }, { id: '2', password: 'second99' }]
  const { call, client, store } = setup({ users, secret: 's'.repeat(40) })
  const signIn = async (password) => `cashew_session=${cookieOf(await call('POST', '/api/login', { body: JSON.stringify({ password }) }))}`
  const one = await signIn('first person password')
  const two = await signIn('second99')
  assert.equal(body(await call('GET', '/api/status', { cookie: one })).user, '1')
  assert.equal(body(await call('GET', '/api/status', { cookie: two })).user, '2')
  // Each sees only their own email (the second has none set).
  assert.equal(body(await call('GET', '/api/status', { cookie: one })).email, 'one@example.com')
  assert.equal(body(await call('GET', '/api/status', { cookie: two })).email, null)
  assert.equal(body(await call('GET', '/api/status')).email, undefined)

  // The second person connects their bank.
  await call('POST', '/api/connect', { cookie: two, body: JSON.stringify({ name: 'Mock ASPSP', country: 'DK' }) })
  const { state } = client.calls.at(-1)[1]
  // Someone else can't finish their login.
  assert.match((await call('GET', `/api/callback?state=${state}&code=c1`, { cookie: one })).headers.Location, /as%20yourself|as\+yourself/)
  await call('POST', '/api/connect', { cookie: two, body: JSON.stringify({ name: 'Mock ASPSP', country: 'DK' }) })
  const again = client.calls.at(-1)[1].state
  assert.match((await call('GET', `/api/callback?state=${again}&code=c2`, { cookie: two })).headers.Location, /connected=1/)
  assert.ok(await store.get('u2-session'))
  assert.equal(await store.get('session'), null) // the first person's connection is untouched

  assert.equal(body(await call('GET', '/api/status', { cookie: two })).connected, true)
  assert.equal(body(await call('GET', '/api/status', { cookie: one })).connected, false)
  assert.equal((await call('GET', '/api/data', { cookie: one })).status, 409)
  assert.equal((await call('GET', '/api/data', { cookie: two })).status, 200)
  assert.ok(await store.get('u2-cache'))

  await call('POST', '/api/disconnect', { cookie: two, body: '{}' })
  assert.equal(await store.get('u2-session'), null)
})

test('sign-in cookies from before several users belong to the first', () => {
  const secret = 's'.repeat(40)
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 60_000 })).toString('base64url')
  const old = `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`
  assert.equal(tokenUser(old, secret), '1')
  assert.equal(tokenUser(makeToken(secret, Date.now(), '2'), secret), '2')
})

test('sign-in pauses after ten wrong passwords', async () => {
  const { call } = setup({ password: 'correct horse battery', secret: 's'.repeat(40) })
  const attempt = (password) => call('POST', '/api/login', { body: JSON.stringify({ password }) })
  for (let i = 0; i < 10; i++) assert.equal((await attempt('nope')).status, 401)
  const paused = await attempt('correct horse battery')
  assert.equal(paused.status, 429)
  assert.match(body(paused).error, /Try again in 15 minutes/)
})

test('a setup problem is reported and nothing else runs', async () => {
  const { call } = setup({ problem: 'Missing in Netlify: EB_APP_ID.', password: 'x'.repeat(12), secret: 's'.repeat(40) })
  assert.equal(body(await call('GET', '/api/status')).problem, 'Missing in Netlify: EB_APP_ID.')
  assert.equal((await call('POST', '/api/login', { body: JSON.stringify({ password: 'x'.repeat(12) }) })).status, 503)
})

test('sign-in tokens expire and cannot be altered', () => {
  const token = makeToken('secret', 0)
  assert.equal(tokenValid(token, 'secret', 1000), true)
  assert.equal(tokenValid(token, 'secret', 31 * 86400_000), false)
  assert.equal(tokenValid(token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')), 'secret', 1000), false)
  assert.equal(tokenValid('nonsense', 'secret'), false)
})
