// What the Netlify Functions (netlify/functions/) share: the site's settings, where state is
// kept, and the email adapter. Settings are in Netlify → Site configuration → Environment
// variables (see api.mjs for the list), never in the repo.
import { getStore } from '@netlify/blobs'
import { sqlChoices } from '../server/choices.js'
import { sqlFeedback } from '../server/feedback.js'
import { noNotify, resendNotify } from '../server/notify.js'
import { sqlWaitlist } from '../server/waitlist.js'
import { sqlStore, withFallback } from '../server/db/index.js'
import { supabaseDatabase } from '../server/db/supabase.js'
import { blobStore } from '../server/stores.js'

export const env = (name) => (globalThis.Netlify?.env?.get(name) ?? process.env[name] ?? '').trim()

// The database when one is set, reading anything it lacks from Netlify Blobs (where the
// state was kept before) and copying it over. Netlify Database would plug in the same way:
//   withFallback(sqlStore(postgresDriver(getDatabase().pool)), blobs)   (README, "The database")
// Choices in the app, the waitlist and notes on the app get their own tables (one row each)
// when there is a database.
export function storage() {
  const blobs = blobStore(getStore('cashew', { consistency: 'strong' }))
  const db = supabaseDatabase({ url: env('SUPABASE_DB_URL'), ca: env('SUPABASE_DB_CA') })
  return db
    ? { store: withFallback(sqlStore(db), blobs), choices: sqlChoices(db), waitlist: sqlWaitlist(db), feedback: sqlFeedback(db) }
    : { store: blobs }
}

// Emails to whoever runs cashew (server/notify.js); nothing without RESEND_API_KEY and NOTIFY_EMAIL.
export const notifier = () => resendNotify({ apiKey: env('RESEND_API_KEY'), to: env('NOTIFY_EMAIL'), from: env('NOTIFY_FROM') }) ?? noNotify

// Who runs cashew: they see everyone's notes on the app. OWNER_EMAILS, or else NOTIFY_EMAIL.
export const owners = () => (env('OWNER_EMAILS') || env('NOTIFY_EMAIL')).split(',').map((e) => e.trim()).filter(Boolean)
