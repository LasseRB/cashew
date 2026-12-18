import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ALIVE_COOKIE, REMEMBER_KEY, forgetIfBrowserClosed, remembers, setRemember } from '../src/auth/remember.js'

const storage = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}
const cookies = () => {
  const m = new Map()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), drop: (k) => m.delete(k) }
}

test('remembers by default and keeps signing in as before', () => {
  const store = storage()
  let forgot = 0
  assert.equal(remembers(store), true)
  assert.equal(forgetIfBrowserClosed(store, cookies(), () => forgot++), false)
  assert.equal(forgot, 0)
})

test('unticked: stays signed in while the browser is open, forgets after it closes', () => {
  const store = storage()
  let jar = cookies()
  let forgot = 0
  setRemember(store, jar, false)
  assert.equal(store.getItem(REMEMBER_KEY), '0')
  assert.equal(remembers(store), false)
  // reload, new tab: the session cookie is still there
  assert.equal(forgetIfBrowserClosed(store, jar, () => forgot++), false)
  // browser closed: session cookies gone
  jar = cookies()
  assert.equal(forgetIfBrowserClosed(store, jar, () => forgot++), true)
  assert.equal(forgot, 1)
  assert.equal(jar.get(ALIVE_COOKIE), '1')
  // only once per browser session, so a new sign-in then sticks
  assert.equal(forgetIfBrowserClosed(store, jar, () => forgot++), false)
  assert.equal(remembers(store), false, 'the box starts unticked next time')
})

test('ticking it again goes back to staying signed in', () => {
  const store = storage()
  setRemember(store, cookies(), false)
  setRemember(store, cookies(), true)
  assert.equal(remembers(store), true)
  assert.equal(forgetIfBrowserClosed(store, cookies(), () => assert.fail('should not forget')), false)
})
