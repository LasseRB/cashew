export const kr = (v) => `${Math.abs(Math.round(v)).toLocaleString('da-DK')} kr`
export const signed = (v) => `${Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : ''}${kr(v)}`

const asDate = (iso) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T12:00:00Z`)
const fmt = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options })

export const monthName = (iso) => fmt({ month: 'long' }).format(asDate(iso))
export const monthLabel = (iso) => fmt({ month: 'long', year: 'numeric' }).format(asDate(iso))
// A month or a range of months, for headings: "December 2026", "October – December 2026",
// "November 2025 – February 2026".
export function rangeLabel(from, to) {
  if (from === to) return monthLabel(to)
  if (from.slice(0, 4) === to.slice(0, 4)) return `${monthName(from)} – ${monthLabel(to)}`
  return `${monthLabel(from)} – ${monthLabel(to)}`
}
// The same inside a sentence: "December", "October to December", "November 2025 to February 2026".
export function periodName(from, to) {
  if (from === to) return monthName(to)
  if (from.slice(0, 4) === to.slice(0, 4)) return `${monthName(from)} to ${monthName(to)}`
  return `${monthLabel(from)} to ${monthLabel(to)}`
}
export const dayLabel = (iso) => fmt({ day: 'numeric', month: 'long' }).format(asDate(iso))
// A day for the timelines: "Today", "Yesterday" or "Wednesday 2 December". `today` is a
// day like "2026-12-03" in your own time zone.
export function dayName(iso, today) {
  if (iso === today) return 'Today'
  const yesterday = asDate(today)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  if (iso === yesterday.toISOString().slice(0, 10)) return 'Yesterday'
  return fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(asDate(iso))
}
// Today in your own time zone, as "2026-12-03".
export const localToday = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

// Short account labels for tight places (payment rows, the header): the name, plus
// the last four digits of the account number when another account has the same name.
export function accountLabels(accounts) {
  const count = new Map()
  for (const a of accounts) count.set(a.name, (count.get(a.name) ?? 0) + 1)
  return new Map(
    accounts.map((a) => {
      const digits = String(a.number ?? '').replace(/\D/g, '')
      return [a.id, count.get(a.name) > 1 && digits ? `${a.name} …${digits.slice(-4)}` : a.name]
    }),
  )
}

// A balance with its minus sign kept (kr() shows amounts without one).
export const balanceText = (v) => (Math.round(v) < 0 ? `−${kr(v)}` : kr(v))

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
