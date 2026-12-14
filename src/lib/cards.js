// Which cards and wallets take money from which account. Banks don't list the cards on an
// account, so this reads it from the payments: each card payment says how it was paid
// (`method`, read from the bank's text) and sometimes the card's last four digits (`card`).
// A card shows on every account it has paid from, newest use first.

// Methods that are a card or a phone wallet (Betalingsservice is a direct debit, not a card).
export const CARD_METHODS = ['Visa/Dankort', 'Dankort', 'Visa', 'Mastercard', 'Maestro', 'Apple Pay', 'Google Pay', 'MobilePay']

// Whether a payment made as `method` can be from a card of kind `card`. A Danish
// Visa/Dankort shows as "Dankort" in shops at home and as "Visa" abroad and online.
const fits = (method, card) => method === card || (card === 'Visa/Dankort' && (method === 'Visa' || method === 'Dankort'))

// Moves card `from`'s payments into card `to` and drops `from` from the list.
function fold(cards, from, to) {
  to.count += from.count
  if (from.last > to.last) to.last = from.last
  cards.splice(cards.indexOf(from), 1)
}

const isCard = (t) => t.amount < 0 && !t.transferTo && CARD_METHODS.includes(t.method)

// { [accountId]: [{ method, card, count, last }] }; `card` is the last four digits or null.
export function cardsByAccount(transactions) {
  const found = {}
  for (const t of transactions) {
    if (!isCard(t)) continue
    const key = `${t.method}|${t.card ?? ''}`
    const list = (found[t.account] ??= new Map())
    const entry = list.get(key) ?? { method: t.method, card: t.card ?? null, count: 0, last: t.date }
    entry.count++
    if (t.date > entry.last) entry.last = t.date
    list.set(key, entry)
  }
  const out = {}
  for (const [account, list] of Object.entries(found)) {
    const cards = [...list.values()]
    // The same digits on the same account are one card ("Visa ··4417" is the Visa side of
    // "Visa/Dankort ··4417").
    for (const c of cards.filter((c) => c.card)) {
      if (!cards.includes(c)) continue
      const same = cards.find((o) => o !== c && o.card === c.card && fits(c.method, o.method))
      if (same) fold(cards, c, same)
    }
    // A payment without digits belongs to the one numbered card it fits on the account.
    // With two that fit, it is left on its own rather than guessed.
    for (const bare of cards.filter((c) => !c.card)) {
      const numbered = cards.filter((c) => c.card && fits(bare.method, c.method))
      if (numbered.length === 1) fold(cards, bare, numbered[0])
    }
    out[account] = cards.sort((a, b) => b.last.localeCompare(a.last) || b.count - a.count)
  }
  return out
}

// When a card was last used: "today", "12 December" in the same year as `asOf`, else "March 2025".
export function usedLabel(iso, asOf, { dayLabel, monthLabel }) {
  if (iso === asOf) return 'today'
  return iso.slice(0, 4) === asOf.slice(0, 4) ? dayLabel(iso) : monthLabel(iso)
}

// Every card once, with the accounts it has paid from, newest use first.
// `accounts` are [{ id, cards }] as useLedger gives them.
export function allCards(accounts) {
  const merged = new Map()
  for (const a of accounts) {
    for (const c of a.cards ?? []) {
      const key = `${c.method}|${c.card ?? ''}`
      const m = merged.get(key) ?? { ...c, count: 0, accounts: [] }
      m.count += c.count
      if (c.last > m.last) m.last = c.last
      m.accounts.push(a.id)
      merged.set(key, m)
    }
  }
  return [...merged.values()].sort((a, b) => b.last.localeCompare(a.last))
}

// "Visa/Dankort ··1234" or "Visa/Dankort".
export const cardName = (c) => (c.card ? `${c.method} ··${c.card}` : c.method)
