// Subscriptions (the Subscriptions part of the Bills page, SubscriptionsView.vue): the
// services you pay for again and again, grouped by kind, with what they cost a month.
// Pure logic: no Vue and no browser APIs, so it can be tested with plain Node.
//
// A payment is a subscription when
//   - you said so ("This is a subscription"), or
//   - it is a regular bill (src/lib/bills.js) in your subscriptions category, or to a
//     well-known service (Netflix, Spotify, Telia …), or
//   - it is a payment to such a service, or in your subscriptions category, that came back
//     about every month, quarter, half year or year, even if it didn't count as a bill
//     (shown as "Maybe": you say yes or no).
// The rest of the regular bills are "other regular payments" (rent, loans, insurance …),
// where you can say one is a subscription after all.
import { addDays, billKey, daysBetween, regularBills } from './bills.js'

// Kinds of subscription, and names that tell them apart. The first that matches wins.
export const KINDS = [
  ['tv', 'Film and TV', ['netflix', 'hbo', 'max.com', 'viaplay', 'disney', 'tv 2', 'tv2', 'youtube', 'prime video', 'primevideo', 'amazon prime', 'skyshowtime', 'dropout', 'crunchyroll', 'nebula', 'curiosity', 'mubi', 'paramount', 'apple tv', 'dr tv', 'filmstriben', 'c more']],
  ['audio', 'Music, books and podcasts', ['spotify', 'tidal', 'deezer', 'apple music', 'audible', 'storytel', 'mofibo', 'bookbeat', 'nextory', 'podimo', 'saxo premium', 'patreon']],
  ['phone', 'Phone and internet', ['telia', 'telenor', 'yousee', 'cbb', 'lebara', 'oister', 'hi3g', '3 danmark', 'call me', 'callme', 'stofa', 'waoo', 'fastspeed', 'hiper', 'kviknet', 'eesy', 'greentel', 'duka', 'altibox', 'phone plan', 'mobilabonnement']],
  ['software', 'Apps, cloud and software', ['icloud', 'apple.com', 'apple com', 'app store', 'itunes', 'google', 'dropbox', 'microsoft', 'office 365', 'adobe', 'anthropic', 'claude.ai', 'openai', 'chatgpt', 'github', '1password', 'lastpass', 'bitwarden', 'notion', 'evernote', 'canva', 'figma', 'proton', 'nordvpn', 'expressvpn', 'mullvad', 'duolingo', 'headspace', 'calm.com']],
  ['news', 'News and magazines', ['politiken', 'berlingske', 'jyllands', 'information', 'zetland', 'weekendavisen', 'ekstra bladet', 'ekstrabladet', 'børsen', 'borsen', 'altinget', 'kristeligt', 'economist', 'nytimes', 'new york times', 'guardian', 'substack', 'readly']],
  ['fitness', 'Fitness and health', ['fitness', 'gym', 'fitness world', 'fitnessworld', 'sats', 'puregym', 'loop fitness', 'fitness dk', 'strava', 'fitbit', 'peloton', 'crossfit', 'yoga', 'klatre', 'svømme']],
  ['games', 'Games', ['playstation', 'xbox', 'nintendo', 'ea play', 'ubisoft', 'game pass', 'twitch']],
]
export const OTHER = 'other'
export const KIND_LABEL = Object.fromEntries([...KINDS.map(([key, label]) => [key, label]), [OTHER, 'Other subscriptions']])

const plain = (text) => ` ${String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, ' ').trim()} `
// Which kind of service a payment's name belongs to, or null when we don't know it.
export function kindOf(name) {
  const text = plain(name)
  for (const [key, , names] of KINDS) if (names.some((n) => text.includes(` ${n} `) || text.includes(` ${n}`))) return key
  return null
}

// Your categories that mean subscriptions ("Subscriptions", "Abonnementer" …).
export const subscriptionCategories = (categories = []) => categories.filter((c) => /subscri|abonnement/i.test(c))

// About how often payments came, in months, from the days between them: 1, 3, 6, 12 or
// null when they don't come back regularly.
function guessEvery(list) {
  if (list.length < 2) return null
  const gaps = list.slice(1).map((t, i) => daysBetween(list[i].date, t.date)).sort((a, b) => a - b)
  const h = gaps.length / 2
  const middle = gaps.length % 2 ? gaps[Math.floor(h)] : (gaps[h - 1] + gaps[h]) / 2
  for (const [every, low, high] of [[1, 24, 38], [3, 80, 100], [6, 165, 200], [12, 330, 400]]) if (middle >= low && middle <= high) return every
  return null
}

// What a payment pattern costs a month: amount / every, to the øre.
const perMonth = (amount, every) => Math.round((amount / every) * 100) / 100

// Everything the Subscriptions part shows, for one account (or 'all'):
//   groups    [{ kind, label, items, monthly }], biggest monthly cost first
//   maybe     payments that look like a subscription, for you to say yes or no
//   others    regular bills that aren't subscriptions, with "This is a subscription"
//   monthly   what all the subscriptions cost a month, on average
//   yearly    the same for a year
//   count     how many subscriptions
// `marks` are your answers: { "account|name": 'yes' | 'no' }. `categories` are your
// category names. The rest is as for regularBills.
export function subscriptionsOverview({ transactions, asOf, scheduled = [], handled = [], fixes = {}, notBills = [], stopped = {}, marks = {}, categories = [], account = 'all' }) {
  const subCats = new Set(subscriptionCategories(categories))
  const onAccount = (key) => account === 'all' || key.slice(0, key.indexOf('|')) === account
  const regular = regularBills(transactions, { asOf, scheduled: [...scheduled, ...transactions.filter((t) => t.planned)], handled, fixes, notBills: [], stopped })
  const byKey = new Map()
  const pool = transactions.filter((t) => !t.transferTo && t.amount < 0 && !t.planned && t.date <= asOf)
  for (const t of pool) {
    const key = billKey(t)
    if (stopped[key] && t.date <= stopped[key]) continue
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(t)
  }
  for (const list of byKey.values()) list.sort((a, b) => a.date.localeCompare(b.date))
  // The amount the time before, when the last one differs from it: a new price.
  const before = (key, amount) => {
    const prev = (byKey.get(key) ?? []).at(-2)
    return prev && Math.abs(-prev.amount - amount) > 1 ? -prev.amount : null
  }
  const item = (key, { name, category, amount, every, lastPaid, payments, guessed = false, regularBill = null }) => {
    const kind = kindOf(name) ?? OTHER
    return {
      id: key,
      key,
      account: key.slice(0, key.indexOf('|')),
      name,
      category,
      kind,
      amount,
      every,
      monthly: perMonth(amount, every),
      lastPaid,
      payments,
      guessed,
      due: regularBill?.due ?? null,
      wasAmount: before(key, amount),
      known: kindOf(name) !== null,
      inCategory: subCats.has(category),
    }
  }
  const isSub = (key, name, category) => marks[key] === 'yes' || (marks[key] !== 'no' && (subCats.has(category) || kindOf(name) !== null))

  const subs = []
  const others = []
  const seen = new Set()
  for (const b of regular) {
    seen.add(b.id)
    if (!onAccount(b.id)) continue
    const lastAmount = b.lastPaid.amount
    const it = item(b.id, { name: b.name, category: b.category, amount: lastAmount, every: b.every, lastPaid: b.lastPaid, payments: b.payments, regularBill: b })
    if (isSub(b.id, b.name, b.category)) subs.push(it)
    else if (!notBills.includes(b.id)) others.push(it)
  }

  // Not regular bills, but a known service or your subscriptions category, coming back about
  // as often as a subscription does. Ones you said yes to always count; with no clear
  // pattern, what they cost a month on average over the last year.
  const maybe = []
  for (const [key, list] of byKey) {
    if (seen.has(key) || !onAccount(key) || marks[key] === 'no') continue
    const last = list.at(-1)
    const yes = marks[key] === 'yes'
    if (!yes && !subCats.has(last.category) && kindOf(last.name) === null) continue
    // More than one payment a month is shopping (in-app purchases, a shop), not a subscription.
    const months = new Set(list.map((t) => t.date.slice(0, 7)))
    let every = months.size === list.length ? guessEvery(list) : null
    let amount = -last.amount
    if (every && daysBetween(last.date, asOf) > every * 31 + 20) continue // most likely stopped
    if (!every) {
      if (!yes) continue
      // Your yes, without a pattern: a month's worth on average over the last year.
      const year = list.filter((t) => t.date > addDays(asOf, -365))
      if (!year.length) continue
      const spanMonths = Math.max(1, Math.min(12, Math.round(daysBetween(year[0].date, asOf) / 30.4) || 1))
      amount = Math.round((year.reduce((s, t) => s - t.amount, 0) / spanMonths) * 100) / 100
      every = 1
    }
    const it = item(key, {
      name: last.name,
      category: last.category,
      amount,
      every,
      lastPaid: { id: last.id, date: last.date, amount: -last.amount },
      payments: [...list].reverse().map((t) => t.id),
      guessed: !yes,
    })
    if (yes) subs.push(it)
    else maybe.push(it)
  }

  const groups = new Map()
  for (const s of subs) {
    if (!groups.has(s.kind)) groups.set(s.kind, [])
    groups.get(s.kind).push(s)
  }
  const sum = (list) => Math.round(list.reduce((s, x) => s + x.monthly, 0) * 100) / 100
  const byName = (a, b) => a.name.localeCompare(b.name, 'da')
  const monthly = sum(subs)
  return {
    groups: [...groups]
      .map(([kind, items]) => ({ kind, label: KIND_LABEL[kind], items: items.sort(byName), monthly: sum(items) }))
      .sort((a, b) => (a.kind === OTHER) - (b.kind === OTHER) || b.monthly - a.monthly),
    maybe: maybe.sort((a, b) => b.monthly - a.monthly),
    others: others.sort(byName),
    monthly,
    yearly: Math.round(monthly * 12 * 100) / 100,
    count: subs.length,
  }
}
