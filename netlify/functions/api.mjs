// The backend on Netlify: the same routes as the local server (server/core.js),
// with the bank key from the site's environment variables, people signing in with
// Netlify Identity, and the bank connection kept in Supabase's Postgres (server/db/), or in
// Netlify Blobs when no database is set. Set these in Netlify
// (Site configuration → Environment variables), never in the repo:
//   EB_APP_ID       your Enable Banking application id
//   EB_PRIVATE_KEY  the whole .pem file (or EB_PRIVATE_KEY_BASE64: the file in base64)
//   SUPABASE_DB_URL the database's connection string (see server/db/supabase.js);
//                   SUPABASE_DB_CA only if the connection asks for it
// For an email each time someone joins the waitlist on the landing page (server/notify.js):
//   RESEND_API_KEY  an API key from resend.com
//   NOTIFY_EMAIL    where the email goes (with Resend's test sender: your Resend account's email)
//   NOTIFY_FROM     optional sender, once you have a domain verified at Resend
// Notes on the app (server/feedback.js), and a daily email about new ones (feedback-digest.mjs):
//   OWNER_EMAILS    who sees everyone's notes: their sign-in emails, comma between them
//                   (without it: NOTIFY_EMAIL)
// Only until each person has signed in once with Netlify Identity (then delete them):
//   APP_EMAIL       the email of the person who used APP_PASSWORD: they keep their data
//   APP_EMAIL_2     the same for APP_PASSWORD_2
import { netlifyIdentity } from '../../server/auth/netlify-identity.js'
import { createApp } from '../../server/core.js'
import { createClient } from '../../server/enablebanking.js'
import { env, notifier, owners, storage } from '../setup.mjs'

function privateKey() {
  const b64 = env('EB_PRIVATE_KEY_BASE64')
  const pem = b64 ? Buffer.from(b64, 'base64').toString('utf8') : env('EB_PRIVATE_KEY').replace(/\\n/g, '\n')
  return pem.includes('PRIVATE KEY') ? pem : null
}

// Without the bank key the server does nothing but say what is missing.
function setupProblem() {
  const missing = ['EB_APP_ID'].filter((name) => !env(name))
  if (!privateKey()) missing.push('EB_PRIVATE_KEY')
  if (missing.length) return `The server is not set up yet. Missing in Netlify: ${missing.join(', ')}.`
  return null
}

let handle
function app(origin) {
  if (handle) return handle
  const problem = setupProblem()
  const appUrl = env('URL') || origin // Netlify sets URL to the site's main address
  handle = createApp({
    client: problem ? null : createClient({ appId: env('EB_APP_ID'), privateKey: privateKey() }),
    ...storage(),
    appUrl,
    redirectUrl: `${appUrl}/api/callback`, // register this at Enable Banking
    auth: netlifyIdentity(),
    notify: notifier(),
    owners: owners(),
    legacyAccounts: { [env('APP_EMAIL')]: '1', [env('APP_EMAIL_2')]: '2' },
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
