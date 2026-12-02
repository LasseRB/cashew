// Suggests categories for payments that need sorting, from what you sorted before and
// from well-known shop names. Plain functions, so they can be tested.
import { UNSORTED, direction } from './finance.js'

// Words that say nothing about the shop: payment methods, card words, company forms.
const STOP = new Set([
  'mobilepay', 'mobile', 'pay', 'visa', 'mastercard', 'maestro', 'dankort', 'card', 'kort', 'køb', 'nota',
  'betaling', 'payment', 'overførsel', 'the', 'and', 'og', 'aps', 'dk', 'www', 'com', 'net', 'den', 'fra', 'til',
])

// Lower case, punctuation as spaces. Words with digits (card numbers, references, dates,
// amounts) are left out, except plain 3–4 digit numbers that can be a shop's name
// ("365" for 365discount, "1000" in "Rema 1000").
export function words(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && (!/\d/.test(w) || /^\d{3,4}$/.test(w)))
}
const nameKey = (t) => words(t.name).join(' ')
// The first word that names the shop ("netto" in "Dankort-nota NETTO SLOCHER").
const shopWord = (t) => words(t.name).find((w) => w.length >= 3 && !STOP.has(w)) ?? null

// Well-known Danish and international names, by the category they usually belong in.
// Only used when you have a category with that name.
const KNOWN = {
  Groceries: ['netto', 'rema', '365discount', '365 discount', '365', 'føtex', 'foetex', 'bilka', 'lidl', 'aldi', 'coop', 'irma', 'kvickly', 'superbrugsen',
    'brugsen', 'dagli brugsen', 'meny', 'spar', 'løvbjerg', 'nemlig', 'salling', 'abc lavpris', 'min købmand', 'too good to go', 'supermarket', 'grocery'],
  'Eating out': ['mcdonalds', 'mcdonald s', 'burger king', 'sunset boulevard', 'joe the juice', 'starbucks',
    'espresso house', 'wolt', 'just eat', 'restaurant', 'café', 'cafe', 'pizza', 'sushi', 'kebab', 'bakery', 'bageri'],
  Transport: ['dsb', 'rejsekort', 'movia', 'metro', 'uber', 'bolt', 'circle k', 'q8', 'ok benzin', 'shell', 'ingo',
    'uno x', 'easypark', 'parkman', 'apcoa', 'parkering', 'brobizz', 'letbane', 'taxi', 'flixbus'],
  Subscriptions: ['spotify', 'netflix', 'hbo', 'viaplay', 'disney', 'youtube', 'icloud', 'apple com', 'tv play',
    'adobe', 'microsoft', 'dropbox', 'audible', 'mofibo', 'storytel', 'telia', 'telenor', 'yousee', 'cbb', 'lebara', 'oister'],
  Health: ['apotek', 'apoteket', 'pharmacy', 'tandlæge', 'læge', 'fitness world', 'sats', 'fysioterapi', 'optiker'],
  Shopping: ['zalando', 'amazon', 'ikea', 'matas', 'normal', 'elgiganten', 'power', 'boozt', 'temu', 'shein', 'jysk',
    'bauhaus', 'silvan', 'harald nyborg', 'flying tiger', 'intersport', 'sport', 'ebay', 'dba', 'webshop'],
  Home: ['husleje', 'boligforening', 'ørsted', 'andel energi', 'norlys', 'ewii', 'hofor', 'tryg', 'topdanmark', 'alka',
    'codan', 'gjensidige', 'forsikring', 'insurance', 'electricity'],
  Fun: ['biograf', 'cinema', 'nordisk film', 'kino', 'tivoli', 'steam', 'playstation', 'xbox', 'nintendo',
    'ticketmaster', 'billetlugen', 'billetto'],
  Salary: ['løn', 'salary', 'lønoverførsel'],
}

function bestOf(votes) {
  let best = null
  let all = 0
  for (const [category, v] of votes) {
    all += v.count
    if (!best || v.count > best.count) best = { category, ...v }
  }
  return best && { ...best, share: best.count / all }
}
function vote(map, key, t) {
  if (!key) return
  if (!map.has(key)) map.set(key, new Map())
  const votes = map.get(key)
  const v = votes.get(t.category) ?? { count: 0, example: t.name }
  v.count++
  votes.set(t.category, v)
}

// transactions: every payment. categories: your category names. showsFor(name, dir):
// whether a category is offered for money out/in. dismissed: keys you skipped.
// Returns groups, most payments first:
// { key, category, name, ids, total, reason: { kind: 'same'|'similar'|'known', example, count } }
export function suggestCategories(transactions, { categories, showsFor = () => true, dismissed = [] }) {
  const usable = (name, dir) => categories.includes(name) && showsFor(name, dir)
  const no = new Set(dismissed)
  const byName = new Map()
  const byWord = new Map()
  for (const t of transactions) {
    if (t.transferTo || !t.category || t.category === UNSORTED) continue
    const dir = direction(t)
    vote(byName, `${dir}|${nameKey(t)}`, t)
    vote(byWord, `${dir}|${shopWord(t)}`, t)
  }
  // Longest names first, so "microsoft 365" is found before "365".
  const known = Object.entries(KNOWN)
    .flatMap(([category, list]) => list.map((w) => [` ${w} `, category]))
    .sort((a, b) => b[0].length - a[0].length)

  const groups = new Map()
  for (const t of transactions) {
    if (t.transferTo || t.category !== UNSORTED) continue
    const dir = direction(t)
    let pick = null
    const same = byName.get(`${dir}|${nameKey(t)}`)
    if (same) {
      // A name you sorted before: follow your usual choice, or say nothing if you mixed.
      const best = bestOf(same)
      if (best.share >= 0.6) pick = { key: nameKey(t), category: best.category, reason: { kind: 'same', example: best.example, count: best.count } }
    } else {
      const word = shopWord(t)
      const best = word && byWord.has(`${dir}|${word}`) ? bestOf(byWord.get(`${dir}|${word}`)) : null
      if (best && best.count >= 2 && best.share >= 0.8) {
        pick = { key: word, category: best.category, reason: { kind: 'similar', example: best.example, count: best.count } }
      } else {
        const text = ` ${words(`${t.name} ${t.bankText ?? ''}`).join(' ')} `
        const hit = known.find(([w, category]) => text.includes(w) && usable(category, dir))
        if (hit) pick = { key: hit[0].trim(), category: hit[1], reason: { kind: 'known', example: hit[0].trim() } }
      }
    }
    if (!pick || !usable(pick.category, dir)) continue
    const id = `${pick.key}→${pick.category}`
    if (no.has(id)) continue
    if (!groups.has(id)) groups.set(id, { key: id, category: pick.category, reason: pick.reason, items: [] })
    groups.get(id).items.push(t)
  }

  return [...groups.values()]
    .map((g) => {
      const names = new Map()
      for (const t of g.items) names.set(t.name, (names.get(t.name) ?? 0) + 1)
      const name = [...names].sort((a, b) => b[1] - a[1])[0][0]
      return { key: g.key, category: g.category, reason: g.reason, name, ids: g.items.map((t) => t.id), total: g.items.reduce((s, t) => s + t.amount, 0) }
    })
    .sort((a, b) => b.ids.length - a.ids.length || Math.abs(b.total) - Math.abs(a.total))
}
