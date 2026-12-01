export const kr = (v) => `${Math.abs(Math.round(v)).toLocaleString('da-DK')} kr`
export const signed = (v) => `${Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : ''}${kr(v)}`

const asDate = (iso) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T12:00:00Z`)
const fmt = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options })

export const monthName = (iso) => fmt({ month: 'long' }).format(asDate(iso))
export const monthLabel = (iso) => fmt({ month: 'long', year: 'numeric' }).format(asDate(iso))
export const dayLabel = (iso) => fmt({ day: 'numeric', month: 'long' }).format(asDate(iso))

export function initials(name) {
  return name
    .replace(/^(To|From|MobilePay|CARD \d+) /, '')
    .split(/[ ,]+/)
    .filter((word) => /^[\p{L}\d]/u.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}
