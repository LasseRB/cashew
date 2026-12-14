// Turns Enable Banking's account data into the shape the app uses (see README).
// Plain functions with no network access, so they can be tested.
import { UNSORTED } from '../src/lib/finance.js'

// Which balance to show, best first: available balances before booked ones.
const BALANCE_ORDER = ['CLAV', 'ITAV', 'XPCD', 'ITBD', 'CLBD', 'OPAV', 'PRCD', 'VALU', 'OTHR']

const money = (amount) => Math.round(Math.abs(Number(amount)) * 100) / 100

// A stable id for an account, so saved category choices survive reconnecting.
// (The `uid` Enable Banking gives changes with every new connection.)
export function accountKey(account) {
  return account.account_id?.iban || account.account_id?.other?.identification || account.uid
}

// Banks often put the holder's name in `name` ("Anders Madsen" on every account),
// so the product ("Grundkonto") says more. The app tells same-named accounts apart
// by their number (see accountLabels in src/lib/format.js).
export function accountName(account) {
  const iban = account.account_id?.iban
  return account.product || account.name || (iban ? `Account …${iban.slice(-4)}` : 'Account')
}
// The account number as people know it: a Danish registration and account number
// ("2030 1544117544"), other IBANs in groups of four.
export function formatNumber(iban) {
  const clean = String(iban ?? '').replace(/\s+/g, '')
  if (!clean) return ''
  if (/^DK\d{16}$/.test(clean)) return `${clean.slice(4, 8)} ${clean.slice(8)}`
  return clean.replace(/(.{4})/g, '$1 ').trim()
}
// What the bank says about an account beyond its name: its kind (`cash_account_type`, an
// ISO 20022 code), product, currency, private or business, credit limit and the bank's own
// description. Only what the bank filled in is kept.
const ACCOUNT_TYPES = {
  CACC: 'Current account', TRAN: 'Current account', SLRY: 'Salary account', SVGS: 'Savings account',
  LLSV: 'Savings account', ONDP: 'Savings account', MOMA: 'Savings account', CARD: 'Card account',
  LOAN: 'Loan', MGLD: 'Loan', ODFT: 'Overdraft account', TAXE: 'Tax account', CASH: 'Cash account',
}
export function accountInfo(account) {
  const limit = [].concat(account.credit_limit ?? [])[0]
  const info = {
    type: ACCOUNT_TYPES[account.cash_account_type],
    product: account.product || undefined,
    currency: account.currency || undefined,
    use: { PRIV: 'Private', ORGA: 'Business' }[account.usage],
    creditLimit: limit?.amount != null ? money(limit.amount) : undefined,
    about: clean(account.details) || undefined,
  }
  return Object.fromEntries(Object.entries(info).filter(([, v]) => v !== undefined))
}

// The last four digits of a card, when the bank's text shows a masked card number
// ("XXXX XXXX XXXX 1234", "****1234", "kort 1234", "card no. 1234").
const CARD_DIGITS = [
  /(?:[x*•]{4}[ -]?){1,3}[x*•]{0,4}[ -]?(\d{4})\b/i,
  /\b(?:card|kort)(?:\s*(?:no|nr|number|nummer)\.?)?\s*[x*•]*(\d{4})\b(?![.,]\d)/i,
]
export function cardDigits(text) {
  for (const pattern of CARD_DIGITS) {
    const found = String(text ?? '').match(pattern)
    if (found) return found[1]
  }
  return undefined
}

// A Danish IBAN ends with the account number people write in transfer texts.
const accountNumber = (iban) => (iban?.startsWith('DK') ? iban.slice(-10) : null)

export function pickBalance(balances = []) {
  const found = BALANCE_ORDER.map((type) => balances.find((b) => b.balance_type === type)).find(Boolean)
  const chosen = found ?? balances[0]
  if (!chosen) return 0
  const value = money(chosen.balance_amount.amount)
  return Number(chosen.balance_amount.amount) < 0 ? -value : value
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" }
const clean = (text) =>
  (text ?? '').replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (e) => ENTITIES[e]).replace(/\s+/g, ' ').trim()

// Bank texts carry card details, dates and reference numbers that change every time.
// Removing them makes repeat payments share a name, so category choices can follow.
export function cleanName(raw) {
  const text = clean(raw)
  const name = text
    // "Visa køb 90.00 MURRES CAFE STOCKHOLM Den 04.06" -> "MURRES CAFE STOCKHOLM"
    .replace(/^(?:visa|mastercard|maestro)(?:\/dankort)? køb [\d.,]+ (?:[A-Z]{3} )?(.+?)(?: den \d{1,2}\.\d{1,2})?$/i, '$1')
    // "Dankort-nota Netto Slocher 7488" -> "Netto Slocher"
    .replace(/^dankort-nota (.+?)(?: \d{3,})?$/i, '$1')
    // "DK-NOTAC5191 365 VALBY" -> "365 VALBY" (the code after DK-NOTA is the payment's own reference)
    .replace(/^dk-nota(?:[a-z]*\d+)?\s+(?=\S)/i, '')
    // trailing references like "1670018411450212" or "3722200011GEB", but not "konto nr. 123…"
    .replace(/(?<!nr\.)(?: [\w-]*\d{6,}[\w-]*)+$/, '')
    .trim()
  return name || text
}

// The name as cleanName gave it before DK-NOTA texts were tidied. Payment ids built from
// the name (for banks that give none) use this, so they stay the same and saved category
// choices still match. Never change it.
function idName(raw) {
  const text = clean(raw)
  const name = text
    .replace(/^(?:visa|mastercard|maestro)(?:\/dankort)? køb [\d.,]+ (?:[A-Z]{3} )?(.+?)(?: den \d{1,2}\.\d{1,2})?$/i, '$1')
    .replace(/^dankort-nota (.+?)(?: \d{3,})?$/i, '$1')
    .replace(/(?<!nr\.)(?: [\w-]*\d{6,}[\w-]*)+$/, '')
    .trim()
  return name || text
}

// How a payment was made, when the bank's text says so ("DK-NOTA…" is a Dankort payment).
const METHODS = [
  [/visa\/dankort/i, 'Visa/Dankort'],
  [/\bdk-nota|\bdankort/i, 'Dankort'],
  [/\bmobilepay\b/i, 'MobilePay'],
  [/\bapple ?pay\b/i, 'Apple Pay'],
  [/\bgoogle ?pay\b/i, 'Google Pay'],
  [/\bvisa\b/i, 'Visa'],
  [/\bmastercard\b/i, 'Mastercard'],
  [/\bmaestro\b/i, 'Maestro'],
  [/\bbetalingsservice\b/i, 'Betalingsservice'],
]
export function paymentMethod(text) {
  return METHODS.find(([pattern]) => pattern.test(text ?? ''))?.[1]
}

// Words that suggest money moved between accounts (Danish and English).
const TRANSFER_WORDS = /overf[øo]r|transfer|til konto|fra konto|egen konto|opsparing/i

// Counts the bank's payment statuses, and how many pending ones carry a booking date.
// For the server log only: no amounts, names or texts.
export function statusSummary(raw) {
  const summary = { total: raw.length, byStatus: {}, pendingWithBookingDate: 0, oldestPendingDate: null, newestPendingDate: null }
  for (const t of raw) {
    const status = t.status ?? 'none'
    summary.byStatus[status] = (summary.byStatus[status] ?? 0) + 1
    if (status !== 'PDNG') continue
    if (t.booking_date) summary.pendingWithBookingDate++
    const date = t.booking_date || t.value_date || t.transaction_date
    if (!date) continue
    if (!summary.oldestPendingDate || date < summary.oldestPendingDate) summary.oldestPendingDate = date
    if (!summary.newestPendingDate || date > summary.newestPendingDate) summary.newestPendingDate = date
  }
  return summary
}

export function toTransactions(raw, accountId) {
  const seen = new Map()
  return raw.map((t) => {
    const out = t.credit_debit_indicator === 'DBIT'
    const amount = out ? -money(t.transaction_amount.amount) : money(t.transaction_amount.amount)
    const date = t.booking_date || t.value_date || t.transaction_date
    const text = clean([].concat(t.remittance_information ?? []).join(' '))
    const party = clean(out ? t.creditor?.name : t.debtor?.name)
    const name = cleanName(party || text) || (out ? 'Payment out' : 'Payment in')
    // Banks usually give an id. If not, build one from the details and count repeats.
    let ref = t.entry_reference || t.transaction_id
    if (!ref) {
      const base = `${date}|${amount}|${idName(party || text) || (out ? 'Payment out' : 'Payment in')}|${text}`
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      ref = `${base}|${n}`
    }
    return {
      id: `${accountId}:${ref}`,
      date,
      account: accountId,
      name,
      amount,
      category: UNSORTED,
      transferTo: undefined,
      // Some banks call payments pending after booking them. A booking date means booked.
      pending: t.status === 'PDNG' && !t.booking_date,
      // The bank's own wording, when it says more than the tidied name.
      bankText: (() => {
        const raw = [party, text].filter(Boolean).join(' · ')
        return raw && raw !== name ? raw : undefined
      })(),
      method: paymentMethod(`${party} ${text}`),
      card: cardDigits(`${party} ${text}`),
      otherIban: (out ? t.creditor_account : t.debtor_account)?.iban,
      text: `${party} ${text}`,
    }
  })
}

// Marks payments between your own accounts as transfers, so they are not counted
// as spending or income: by the other account's IBAN, by one of your account numbers
// in the text, or by an opposite amount on the same day in another of your accounts
// when one side reads like a transfer. (Amount alone gave false matches: a wrongly
// hidden payment is worse than a missed transfer, which you can still see.)
export function markTransfers(transactions, accounts) {
  const byIban = new Map(accounts.filter((a) => a.iban).map((a) => [a.iban, a.id]))
  const byNumber = accounts.map((a) => [accountNumber(a.iban), a.id]).filter(([n]) => n)
  for (const t of transactions) {
    const other =
      byIban.get(t.otherIban) ?? byNumber.find(([n, id]) => id !== t.account && t.text.includes(n))?.[1]
    if (other && other !== t.account) t.transferTo = other
  }
  // A text naming an account number that is not yours is a payment to someone else.
  const own = new Set(byNumber.map(([n]) => n))
  const othersAccount = (t) => (t.text.match(/\b\d{10}\b/g) ?? []).some((n) => !own.has(n))
  const looksLikeTransfer = (t) => TRANSFER_WORDS.test(t.text) && !othersAccount(t)
  const open = transactions.filter((t) => !t.transferTo && !othersAccount(t))
  for (const t of open) {
    if (t.transferTo || t.amount >= 0) continue
    const match = open.find(
      (u) =>
        !u.transferTo && u.account !== t.account && u.date === t.date && u.amount === -t.amount &&
        (looksLikeTransfer(t) || looksLikeTransfer(u)),
    )
    if (match) {
      t.transferTo = match.account
      match.transferTo = t.account
    }
  }
  for (const t of transactions) {
    if (t.transferTo) t.category = null
    delete t.otherIban
    delete t.text
  }
  return transactions
}

// accounts: [{ id, uid, name, iban, info, balances, transactions }] with raw Enable Banking
// data (`info` from accountInfo).
export function toAppData(accounts, asOf) {
  const list = accounts.map((a) => ({
    id: a.id, name: a.name, balance: pickBalance(a.balances), iban: a.iban,
    ...(a.info && Object.keys(a.info).length ? { info: a.info } : {}),
  }))
  const transactions = markTransfers(
    accounts.flatMap((a) => toTransactions(a.transactions, a.id)),
    list,
  ).sort((x, y) => x.date.localeCompare(y.date))
  return {
    asOf,
    accounts: list.map(({ iban, ...rest }) => (iban ? { ...rest, number: formatNumber(iban) } : rest)),
    transactions,
    scheduled: [],
  }
}

// Adds payments saved from earlier downloads to fresh data, so history the bank no
// longer gives stays in the app. `saved` is { [accountId]: [payment] }; `since` is
// { [accountId]: 'YYYY-MM-DD' }, the first day just downloaded for each account.
// From that day on the bank's fresh data counts (payments may have changed, or a
// pending one gone); before it, saved payments fill in what the bank left out.
// Returns the merged data and what to save next time.
export function keepHistory(data, saved = {}, since = {}) {
  const history = { ...saved }
  const fresh = new Set(data.transactions.map((t) => t.id))
  const older = []
  for (const { id } of data.accounts) {
    const start = since[id]
    const kept = (saved[id] ?? []).filter((t) => !t.pending && !fresh.has(t.id) && (!start || t.date < start))
    older.push(...kept)
    history[id] = [...kept, ...data.transactions.filter((t) => t.account === id && !t.pending)]
      .sort((x, y) => x.date.localeCompare(y.date))
  }
  return {
    data: { ...data, transactions: [...older, ...data.transactions].sort((x, y) => x.date.localeCompare(y.date)) },
    history,
  }
}
