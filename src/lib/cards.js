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

// Wallets pay with a card inside them, so they have no card number of their own.
export const WALLETS = ['Apple Pay', 'Google Pay', 'MobilePay']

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
    // With two that fit, it is left on its own rather than guessed. With none numbered,
    // "Dankort" and "Visa" join the account's one Visa/Dankort.
    for (const bare of cards.filter((c) => !c.card)) {
      const numbered = cards.filter((c) => c.card && fits(bare.method, c.method))
      const other = cards.filter((c) => c !== bare && c.method !== bare.method && fits(bare.method, c.method))
      if (numbered.length === 1) fold(cards, bare, numbered[0])
      else if (!numbered.length && other.length === 1) fold(cards, bare, other[0])
    }
    out[account] = cards.sort((a, b) => b.last.localeCompare(a.last) || b.count - a.count)
  }
  return out
}

// Where the digits you type for a card are kept: by account and kind of card.
export const cardKey = (account, method) => `${account}|${method}`

// Adds the digits you typed to cards the bank shows no number for. `typed` is
// { [cardKey]: '1234' }. Cards you can type digits for get `key`; typed digits get `typed`.
// A Visa/Dankort also finds digits typed while it showed as "Dankort" or "Visa".
export function withTypedDigits(byAccount, typed) {
  const out = {}
  for (const [account, cards] of Object.entries(byAccount)) {
    out[account] = cards.map((c) => {
      if (c.card || WALLETS.includes(c.method)) return c
      const methods = c.method === 'Visa/Dankort' ? ['Visa/Dankort', 'Dankort', 'Visa'] : [c.method]
      const digits = methods.map((m) => typed[cardKey(account, m)]).find(Boolean)
      return { ...c, key: cardKey(account, c.method), card: digits ?? null, typed: Boolean(digits) }
    })
  }
  return out
}

// When a card was last used: "today", "12 December" in the same year as `asOf`, else "March 2025".
export function usedLabel(iso, asOf, { dayLabel, monthLabel }) {
  if (iso === asOf) return 'today'
  return iso.slice(0, 4) === asOf.slice(0, 4) ? dayLabel(iso) : monthLabel(iso)
}

// Every card once, with the accounts it has paid from, newest use first. Cards with the
// same digits are one card; cards without are one per account (or one per wallet).
// `accounts` are [{ id, cards }] as useLedger gives them; `keys` are the cardKeys to save
// typed digits under.
export function allCards(accounts) {
  const merged = new Map()
  for (const a of accounts) {
    for (const c of a.cards ?? []) {
      const id = c.card ? `${c.method}|${c.card}` : WALLETS.includes(c.method) ? c.method : `${c.method}|@${a.id}`
      const m = merged.get(id) ?? { ...c, count: 0, accounts: [], keys: [] }
      m.count += c.count
      if (c.last > m.last) m.last = c.last
      m.accounts.push(a.id)
      if (c.key) m.keys.push(c.key)
      merged.set(id, m)
    }
  }
  return [...merged.values()].sort((a, b) => b.last.localeCompare(a.last))
}

// "Visa/Dankort ··1234" or "Visa/Dankort".
export const cardName = (c) => (c.card ? `${c.method} ··${c.card}` : c.method)
