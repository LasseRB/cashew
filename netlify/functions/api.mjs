// The backend on Netlify: the same routes as the local server (server/core.js),
// with the key and password from the site's environment variables and the bank
// connection kept in Netlify Blobs. Set these in Netlify (Site configuration →
// Environment variables), never in the repo:
//   EB_APP_ID       your Enable Banking application id
//   EB_PRIVATE_KEY  the whole .pem file (or EB_PRIVATE_KEY_BASE64: the file in base64)
//   APP_PASSWORD    the password for signing in to cashew (at least 12 characters)
//   APP_PASSWORD_2  optional: a second person's password (at least 8 characters). They
//                   connect their own bank and see only their own accounts.
//   APP_EMAIL       optional: your email, shown in the user menu with its Gravatar picture
//   APP_EMAIL_2     optional: the second person's email
//   SESSION_SECRET  a long random string that signs the sign-in cookie
import { getStore } from '@netlify/blobs'
import { createApp } from '../../server/core.js'
import { createClient } from '../../server/enablebanking.js'
import { blobStore } from '../../server/stores.js'

const env = (name) => (globalThis.Netlify?.env?.get(name) ?? process.env[name] ?? '').trim()

function privateKey() {
  const b64 = env('EB_PRIVATE_KEY_BASE64')
  const pem = b64 ? Buffer.from(b64, 'base64').toString('utf8') : env('EB_PRIVATE_KEY').replace(/\\n/g, '\n')
  return pem.includes('PRIVATE KEY') ? pem : null
}

// Fail closed: without a strong password and a secret, the server does nothing.
function setupProblem() {
  const missing = ['EB_APP_ID', 'APP_PASSWORD', 'SESSION_SECRET'].filter((name) => !env(name))
  if (!privateKey()) missing.push('EB_PRIVATE_KEY')
  if (missing.length) return `The server is not set up yet. Missing in Netlify: ${missing.join(', ')}.`
  if (env('APP_PASSWORD').length < 12) return 'APP_PASSWORD in Netlify must be at least 12 characters.'
  if (env('APP_PASSWORD_2') && env('APP_PASSWORD_2').length < 8) return 'APP_PASSWORD_2 in Netlify must be at least 8 characters.'
  if (env('APP_PASSWORD_2') === env('APP_PASSWORD')) return 'APP_PASSWORD_2 must be different from APP_PASSWORD.'
  if (env('SESSION_SECRET').length < 32) return 'SESSION_SECRET in Netlify must be at least 32 characters.'
  return null
}

let handle
function app(origin) {
  if (handle) return handle
  const problem = setupProblem()
  const appUrl = env('URL') || origin // Netlify sets URL to the site's main address
  handle = createApp({
    client: problem ? null : createClient({ appId: env('EB_APP_ID'), privateKey: privateKey() }),
    store: blobStore(getStore('cashew', { consistency: 'strong' })),
    appUrl,
    redirectUrl: `${appUrl}/api/callback`, // register this at Enable Banking
    users: [
      { id: '1', password: env('APP_PASSWORD') || 'unset', email: env('APP_EMAIL') },
      { id: '2', password: env('APP_PASSWORD_2'), email: env('APP_EMAIL_2') },
    ],
    secret: env('SESSION_SECRET') || 'unset',
    problem,
  })
  return handle
}

export default async (request, context) => {
  const url = new URL(request.url)
  const body = request.method === 'POST' ? await request.text() : ''
  if (body.length > 10_000) return Response.json({ error: 'Request too large' }, { status: 413 })
  const out = await app(url.origin)({
    method: request.method,
    path: url.pathname,
    query: url.searchParams,
    headers: Object.fromEntries(request.headers),
    body,
    ip: context.ip,
  })
  return new Response(out.body || null, { status: out.status, headers: out.headers })
}

export const config = { path: '/api/*' }
