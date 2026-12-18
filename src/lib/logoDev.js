// Logos from Logo.dev (https://www.logo.dev), for payees the app has no logo for.
// The browser asks img.logo.dev for a shop's logo by its web address (when the bank's text
// has one, like NETFLIX.COM) or else by its name. Needs a publishable key (pk_..., made to be
// used in a browser) in VITE_LOGO_DEV_KEY when the app is built; without one, nothing is asked.
// Plain logic, tested.

export const LOGO_DEV_KEY = (import.meta.env?.VITE_LOGO_DEV_KEY ?? '').trim()

// What to ask Logo.dev for: { domain } or { name }. Kept in your choices as `site`, so only
// letters, digits, spaces and . - & ' in a short text.
export const SITE = /^(domain|name):[\p{L}\p{N}][\p{L}\p{N} .&'-]{0,79}$/u

// Words in a bank's text that say nothing about who was paid.
const NOISE = new Set(
  ('mobilepay mobile pay betalingsservice bs pbs nets dankort visa mastercard maestro card kort køb kob koeb ' +
    'overførsel overforsel overfoersel transfer payment betaling faktura invoice aps a/s as ab ltd inc gmbh ' +
    'the og and fra til from to nota dk-nota dankort-nota visa-nota dk').split(' '),
)

// A web address in the bank's text, like "NETFLIX.COM 866-579-7172" or "www.zalando.dk".
const DOMAIN = /\b(?:www\.)?((?:[a-z0-9-]+\.)+(?:com|dk|net|org|io|se|no|de|eu|co\.uk|uk|fr|nl|app|tv|fm|me))\b/i

// From a payee's name in the bank's text, what to ask Logo.dev for, or null when there is
// nothing to go on (only numbers, a card number, a few letters).
export function guessSite(payee) {
  const text = String(payee ?? '').normalize('NFC')
  const domain = text.match(DOMAIN)?.[1]
  if (domain) return `domain:${domain.toLowerCase()}`
  const words = text
    .toLowerCase()
    .replace(/\b(apple|google) ?pay\b/g, ' ')
    .replace(/[*_/\\#:;,()[\]"]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[.'&-]+|[.'&-]+$/g, ''))
    .filter((w) => w.length >= 2 && !NOISE.has(w) && !/\d/.test(w))
  // The first two words: a shop's name comes first, a town or branch often after it.
  const name = words.slice(0, 2).join(' ')
  if (name.replace(/[^\p{L}]/gu, '').length < 3) return null
  return SITE.test(`name:${name}`) ? `name:${name}` : null
}

// What you typed in the picture window's search: a web address, else a name.
export function searchSite(text) {
  const q = String(text ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')
  if (!q) return null
  const site = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(q) ? `domain:${q}` : `name:${q.replace(/\s+/g, ' ')}`
  return SITE.test(site) ? site : null
}

// The image address for a `site`. `fallback=404` makes an unknown shop fail (so we show the
// letters) instead of Logo.dev's own made-up letters.
export function logoDevUrl(site, { key = LOGO_DEV_KEY, size = 64 } = {}) {
  if (!key || !SITE.test(site ?? '')) return undefined
  const [kind, value] = [site.slice(0, site.indexOf(':')), site.slice(site.indexOf(':') + 1)]
  const path = kind === 'domain' ? encodeURIComponent(value) : `name/${encodeURIComponent(value)}`
  const params = new URLSearchParams({ token: key, size: String(size), format: 'png', retina: 'true', fallback: '404' })
  return `https://img.logo.dev/${path}?${params}`
}

// How a `site` reads in the picture window: "netflix.com", "netto".
export const siteLabel = (site) => String(site ?? '').replace(/^(domain|name):/, '')
