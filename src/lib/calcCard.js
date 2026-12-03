// Cards with a number on them can go into the calculator: shift-click one, or drag it onto
// the calculator. Put these attributes on the card with v-bind. Payments and accounts keep
// their own names in the sum; any other number is added under the label given here, with
// the value as shown on the card.
import { rangeLabel } from './format.js'

const clean = (s) => String(s).replace(/[[\]\n]+/g, ' ').replace(/\s+/g, ' ').trim()

export const calcPayment = (id) => ({ 'data-calc-card': `pay:${id}`, draggable: 'true' })
export const calcAccount = (id) => ({ 'data-calc-card': `acct:${id}`, draggable: 'true' })
// `kind` colours it in the calculator: 'in', 'out' or 'num'. `shift: false` leaves
// shift-click to the card's own use (dragging still works).
export function calcValue(label, value, kind = 'num', { shift = true } = {}) {
  return {
    'data-calc-card': 'value',
    'data-calc-label': clean(label),
    'data-calc-value': String(Math.round(value * 100) / 100),
    'data-calc-kind': kind,
    'data-calc-noshift': shift ? null : '',
    draggable: 'true',
  }
}
// "November 2026", or "October – November 2026", plus the account when it is not all of them.
export function calcPeriod(from, to, account) {
  const when = rangeLabel(from, to)
  return account && account.id !== 'all' ? `${when}, ${account.name}` : when
}

// What a card stands for: { pay }, { acct } or { label, value, kind }; null if not a card.
export function readCard(el) {
  const spec = el?.dataset?.calcCard
  if (!spec) return null
  if (spec.startsWith('pay:')) return { pay: spec.slice(4) }
  if (spec.startsWith('acct:')) return { acct: spec.slice(5) }
  const value = Number(el.dataset.calcValue)
  if (!el.dataset.calcLabel || !Number.isFinite(value)) return null
  return { label: el.dataset.calcLabel, value, kind: el.dataset.calcKind || 'num' }
}
