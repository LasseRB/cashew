// Which cards and wallets take money from which account. Banks don't list the cards on an
// account, so this reads it from the payments: each card payment says how it was paid
// (`method`, read from the bank's text) and sometimes the card's last four digits (`card`).
// A card shows on every account it has paid from, newest use first.

// Methods that are a card or a phone wallet (Betalingsservice is a direct debit, not a card).
export const CARD_METHODS = ['Visa/Dankort', 'Dankort', 'Visa', 'Mastercard', 'Maestro', 'Apple Pay', 'Google Pay', 'MobilePay']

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
    // A card seen without digits is the same card as one with them when the method matches
    // and it is the only one of that kind on the account: fold it in.
    for (const bare of cards.filter((c) => !c.card)) {
      const numbered = cards.filter((c) => c.card && c.method === bare.method)
      if (numbered.length !== 1) continue
      numbered[0].count += bare.count
      if (bare.last > numbered[0].last) numbered[0].last = bare.last
      cards.splice(cards.indexOf(bare), 1)
    }
    out[account] = cards.sort((a, b) => b.last.localeCompare(a.last) || b.count - a.count)
  }
  return out
}

// "Visa/Dankort ··1234" or "Visa/Dankort".
export const cardName = (c) => (c.card ? `${c.method} ··${c.card}` : c.method)
