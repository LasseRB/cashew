// Searching the Dashboard Icons list (src/data/dashboard-icons.json, made by
// scripts/icons-index.mjs) for the picture window. Plain logic, tested.
//   index: { icons: [[name, otherNames?, kinds?], ...] }

export const ICON_CDN = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons'
export const iconUrl = (name) => `${ICON_CDN}/webp/${name}.webp`
export const ICON_NAME = /^[a-z0-9][a-z0-9-]{0,79}$/

// "Prime Video", "prime-video" and "prime_video" are all "prime-video".
const slug = (text) =>
  String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// How well one icon fits a search (0 = not at all).
function score([name, others = '', kinds = ''], q) {
  const names = [name, ...others.split(' ').filter(Boolean)]
  if (names.includes(q)) return 100
  if (name.startsWith(q)) return 70
  if (names.some((n) => n.startsWith(q))) return 60
  if (names.some((n) => n.split('-').some((w) => w.startsWith(q)))) return 50
  if (names.some((n) => n.includes(q))) return 30
  const words = q.split('-')
  const all = names.join('-')
  if (words.length > 1 && words.every((w) => all.includes(w))) return 25
  if (q.length >= 4 && kinds.split(' ').some((k) => k.includes(q))) return 10
  return 0
}

// Icons matching what you typed, best first: { name, score }.
export function searchIcons(index, text, limit = 60) {
  const q = slug(text)
  if (!q || !index?.icons) return []
  const found = []
  for (const icon of index.icons) {
    const s = score(icon, q)
    if (s) found.push({ name: icon[0], score: s })
  }
  return found
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
}

// Words in a payment's name that say nothing about who was paid.
const NOISE = new Set(
  ('mobilepay mobile pay betalingsservice bs pbs nets dankort visa mastercard card kort koeb kob ' +
    'overfoersel overforsel transfer payment betaling faktura invoice aps a-s as ab ltd inc gmbh ' +
    'dk com www net org eu the og and fra til from to').split(' '),
)

// Icons that might be this payee, from the words of its name (whole name first).
export function suggestIcons(index, payee, limit = 12) {
  const words = slug(payee).split('-').filter((w) => w.length >= 3 && !NOISE.has(w) && !/^\d+$/.test(w))
  if (!words.length) return []
  const best = new Map()
  const tries = [words.join('-'), ...(words.length > 2 ? [words.slice(0, 2).join('-')] : []), ...words]
  for (const q of tries) {
    for (const hit of searchIcons(index, q, limit)) {
      if (hit.score < 50) continue
      // A match on the whole name counts for more than one on a single word.
      const s = hit.score + (q === tries[0] ? 10 : 0)
      if (s > (best.get(hit.name) ?? 0)) best.set(hit.name, s)
    }
  }
  return [...best]
    .map(([name, s]) => ({ name, score: s }))
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
}
