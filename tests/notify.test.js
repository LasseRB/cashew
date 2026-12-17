import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resendNotify } from '../server/notify.js'

test('resendNotify is off until it has a key and an address', () => {
  assert.equal(resendNotify({ apiKey: '', to: 'me@example.dk' }), null)
  assert.equal(resendNotify({ apiKey: 'k', to: '' }), null)
})

test('resendNotify sends one email through Resend, and says when it could not', async () => {
  const calls = []
  let answer = { ok: true, status: 200, text: async () => '' }
  const fetch = async (url, init) => (calls.push([url, init]), answer)
  const notify = resendNotify({ apiKey: 'key', to: 'me@example.dk', fetch })
  await notify.send({ subject: 'Hi', text: 'There' })
  const [url, init] = calls[0]
  assert.equal(url, 'https://api.resend.com/emails')
  assert.equal(init.headers.Authorization, 'Bearer key')
  assert.deepEqual(JSON.parse(init.body), { from: 'cashew <onboarding@resend.dev>', to: ['me@example.dk'], subject: 'Hi', text: 'There' })

  answer = { ok: false, status: 403, text: async () => 'not allowed' }
  await assert.rejects(notify.send({ subject: 'Hi', text: 'There' }), /403/)
})
