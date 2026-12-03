// The calculator drawer's maths, a little like Soulver: one calculation per line,
// with accounts and payments as @[Name] and plain words ignored. No Vue here, so it
// can be tested on its own.

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayMonth = (iso) => `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}`

// Every name you can put after @, and what it stands for. Accounts go by their name
// (the short label when two share a name); payments by "Name D Mon", with the year
// added for other years and " #2" when the same name has two payments on one day.
// `accounts` includes "All accounts" (id 'all').
export function createRefs({ accounts, transactions, asOf, accountName = (id) => id }) {
  const byKey = new Map()
  const byAccount = new Map()
  const byPayment = new Map()
  for (const a of accounts) {
    const label = a.id === 'all' ? a.name : accountName(a.id)
    const key = label.toLowerCase()
    if (byKey.has(key)) continue
    byKey.set(key, { kind: 'acct', label, value: a.balance, sub: a.number ?? (a.id === 'all' ? 'Balance today, together' : ''), order: 0 })
    byAccount.set(a.id, label)
  }
  const year = asOf.slice(0, 4)
  const newest = [...transactions].sort((a, b) => b.date.localeCompare(a.date) || String(a.id).localeCompare(String(b.id)))
  for (const t of newest) {
    const base = `${t.name} ${dayMonth(t.date)}${t.date.slice(0, 4) === year ? '' : ` ${t.date.slice(0, 4)}`}`
    let label = base
    for (let n = 2; byKey.has(label.toLowerCase()); n++) label = `${base} #${n}`
    byKey.set(label.toLowerCase(), {
      kind: t.amount < 0 ? 'out' : 'in', label, value: t.amount,
      sub: `${dayMonth(t.date)} ${t.date.slice(0, 4)} · ${accountName(t.account)}`, date: t.date,
    })
    byPayment.set(t.id, label)
  }
  // A payment's name alone works too, when only one payment has it (and no account does).
  const nameOnly = new Map()
  for (const t of newest) {
    const key = t.name.toLowerCase()
    if (byKey.has(key) && !nameOnly.has(key)) continue
    nameOnly.set(key, nameOnly.has(key) ? null : byKey.get(byPayment.get(t.id).toLowerCase()))
  }
  // Returns the ref, null when nothing has that name, or 'several' when the name alone is
  // not enough.
  function find(name) {
    const key = name.trim().toLowerCase()
    const hit = byKey.get(key) ?? nameOnly.get(key)
    if (hit === null) return 'several'
    return hit ?? null
  }
  // Accounts first, then payments, newest first.
  const list = [...byKey.values()]
  return { list, find, labelForAccount: (id) => byAccount.get(id), labelForPayment: (id) => byPayment.get(id) }
}

// Where each @[…] reference is in the text, as [start, end) positions. The editor treats
// each one as a single piece: deleted whole, stepped over, never entered.
export function refSpans(text) {
  return [...text.matchAll(/@\[[^\]\n]*\]/g)].map((m) => [m.index, m.index + m[0].length])
}

// What a key does near references, or null to let the textarea handle it. `from`/`to` is
// the selection. Returns { from, to } to delete, or { caret } to move to.
export function refKey(text, key, from, to) {
  const spans = refSpans(text)
  if (key === 'Backspace' || key === 'Delete') {
    let a = from
    let b = to
    if (a === b) {
      const hit = spans.find(([s, e]) => (key === 'Backspace' ? s < a && a <= e : s <= a && a < e))
      if (!hit) return null
      ;[a, b] = hit
    }
    // A selection that cuts through a reference takes all of it.
    for (const [s, e] of spans) {
      if (s < a && a < e) a = s
      if (s < b && b < e) b = e
    }
    return a === from && b === to ? null : { from: a, to: b }
  }
  if (from !== to) return null
  if (key === 'ArrowLeft') {
    const hit = spans.find(([s, e]) => s < from && from <= e)
    return hit ? { caret: hit[0] } : null
  }
  if (key === 'ArrowRight') {
    const hit = spans.find(([s, e]) => s <= from && from < e)
    return hit ? { caret: hit[1] } : null
  }
  return null
}

// A caret inside a reference moves to its nearer edge.
export function snapOutOfRef(text, at) {
  const hit = refSpans(text).find(([s, e]) => s < at && at < e)
  if (!hit) return at
  return at - hit[0] <= hit[1] - at ? hit[0] : hit[1]
}

// Picker matches: accounts first, then payments, at most `limit` of them.
export function searchRefs(refs, query, limit = 60) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (r) => words.every((w) => `${r.label} ${r.sub}`.toLowerCase().includes(w))
  return refs.list.filter(hit).slice(0, limit)
}

// ---------- numbers ----------
const nf = (d) => new Intl.NumberFormat('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d })
// Danish style, whole numbers without decimals: 1.234 / 1.234,50 / −75.
export function money(v) {
  const r = Math.round(v * 100) / 100
  const s = nf(Number.isInteger(r) ? 0 : 2).format(Math.abs(r))
  return `${r < 0 ? '−' : ''}${s}`
}
// Danish style (1.234,50) and plain (1234.5) both work.
export function parseNumber(s) {
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'))
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''))
  return Number(s)
}

// ---------- one line at a time ----------
const OPS = { '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '×': '*', '/': '/', '÷': '/', '^': '^', '(': '(', ')': ')', '%': '%' }
const WORD = /^[a-zæøåé_][a-zæøåé_0-9]*/i

function tokenize(src, ctx) {
  const out = []
  let i = 0
  const isValue = () => {
    const t = out.at(-1)
    return t && (t.t === 'num' || (t.t === 'op' && (t.v === ')' || t.v === '%')))
  }
  while (i < src.length) {
    const rest = src.slice(i)
    let m
    if ((m = rest.match(/^\s+/))) {
      i += m[0].length
      continue
    }
    if ((m = rest.match(/^@\[([^\]]*)\]/))) {
      const ref = ctx.find(m[1])
      if (ref === 'several') throw new Error(`Several payments are called “${m[1].trim()}”: add the date`)
      if (!ref) throw new Error(`No account or payment called “${m[1].trim()}”`)
      out.push({ t: 'num', v: ref.value, sub: true })
      i += m[0].length
      continue
    }
    if ((m = rest.match(/^\d[\d.,]*/))) {
      const s = m[0].replace(/[.,]+$/, '')
      const v = parseNumber(s)
      if (Number.isNaN(v)) throw new Error(`“${s}” is not a number I can read`)
      out.push({ t: 'num', v, s })
      i += s.length
      if (/^k\b/i.test(src.slice(i))) {
        out.at(-1).v *= 1000 // 5k = 5000
        out.at(-1).s += 'k'
        i += 1
      }
      continue
    }
    if (OPS[rest[0]]) {
      out.push({ t: 'op', v: OPS[rest[0]] })
      i++
      continue
    }
    if ((m = rest.match(WORD))) {
      const w = m[0].toLowerCase()
      i += m[0].length
      if (w === 'x' && isValue()) out.push({ t: 'op', v: '*' })
      else if (w === 'of' || w === 'off') out.push({ t: w })
      else if (w === 'sum' || w === 'total') {
        out.push({ t: 'num', v: ctx.sum(), sub: true })
        ctx.usedSum = true
      } else if (w === 'prev' || w === 'ans') {
        if (ctx.prev === null) throw new Error('There is no line above with a result')
        out.push({ t: 'num', v: ctx.prev, sub: true })
      } else if (ctx.vars.has(w)) out.push({ t: 'num', v: ctx.vars.get(w), sub: true })
      // any other word is text, like in Soulver
      continue
    }
    i++ // other characters (kr, :, ...) are ignored
  }
  return out
}

function parse(tokens) {
  let p = 0
  const peek = () => tokens[p]
  const isOp = (...v) => peek()?.t === 'op' && v.includes(peek().v)
  function primary() {
    const t = tokens[p++]
    if (!t) throw new Error('A number is missing')
    if (t.t === 'num') return { v: t.v }
    if (t.t === 'op' && t.v === '(') {
      const e = add()
      if (!isOp(')')) throw new Error('A closing bracket is missing')
      p++
      return e
    }
    if (t.t === 'op' && t.v === '-') {
      const e = postfix()
      return { v: -e.v, pct: e.pct }
    }
    if (t.t === 'op' && t.v === '+') return postfix()
    throw new Error(`I didn’t expect “${t.v ?? t.t}” there`)
  }
  function postfix() {
    let e = primary()
    while (isOp('%')) {
      p++
      e = { v: e.v, pct: true }
    }
    if (e.pct && (peek()?.t === 'of' || peek()?.t === 'off')) {
      const k = tokens[p++].t
      const base = mul()
      return { v: k === 'of' ? (e.v / 100) * base.v : base.v * (1 - e.v / 100) }
    }
    return e
  }
  function pow() {
    const e = postfix()
    if (isOp('^')) {
      p++
      return { v: e.v ** pow().v }
    }
    return e
  }
  function mul() {
    let e = pow()
    while (isOp('*', '/')) {
      const o = tokens[p++].v
      const r = pow()
      const rv = r.pct ? r.v / 100 : r.v
      if (o === '/' && rv === 0) throw new Error('Can’t divide by zero')
      e = { v: o === '*' ? e.v * rv : e.v / rv }
    }
    return e
  }
  function add() {
    let e = mul()
    while (isOp('+', '-')) {
      const o = tokens[p++].v
      const r = mul()
      const d = r.pct && !e.pct ? (e.v * r.v) / 100 : r.v // 500 + 10% = 550
      e = { v: o === '+' ? e.v + d : e.v - d, pct: e.pct && r.pct }
    }
    return e
  }
  const e = add()
  if (p < tokens.length) throw new Error('I couldn’t read the end of this line')
  return e
}

// The line with every name (accounts, payments, sum, prev, your own) swapped for its
// number, like "739 + (−3.783)". Null when there is nothing to swap, or when it would
// only repeat the result.
export function workings(tokens) {
  if (!tokens.some((t) => t.sub)) return null
  if (tokens.length === 1) return null
  let out = ''
  tokens.forEach((t, k) => {
    const prev = tokens[k - 1]
    let s
    if (t.t === 'num') {
      s = t.sub ? money(t.v) : t.s
      // A negative number after something else goes in brackets: 739 + (−3.783).
      if (t.sub && t.v < 0 && prev && !(prev.t === 'op' && prev.v === '(')) s = `(${s})`
    } else if (t.t === 'op') s = { '*': '×', '/': '÷', '-': '−' }[t.v] ?? t.v
    else s = t.t // of, off
    const tight = !prev || (prev.t === 'op' && prev.v === '(') || (t.t === 'op' && (t.v === ')' || t.v === '%'))
      || (prev.t === 'op' && prev.v === '-' && (k === 1 || (tokens[k - 2].t === 'op' && tokens[k - 2].v !== ')' && tokens[k - 2].v !== '%')))
    out += (tight ? '' : ' ') + s
  })
  return out
}

// One result per line: null for text and empty lines, { v, sum } for a number,
// { pct } for a bare percentage, (both with `how`: the line in numbers, see workings), { error } when the line can't be worked out.
// `find` looks up @[names] (see createRefs).
export function evaluate(text, find = () => null) {
  const vars = new Map()
  const results = []
  let block = []
  let prev = null
  for (const raw of text.split('\n')) {
    let line = raw.replace(/\/\/.*$/, '')
    if (!line.trim()) {
      results.push(null)
      block = []
      continue
    }
    let name = null
    let m = line.match(/^\s*([a-zæøåé_][a-zæøåé_0-9]*)\s*=(?!=)\s*(.*)$/i)
    if (m) {
      name = m[1].toLowerCase()
      line = m[2]
    } else if ((m = line.match(/^([^:@\d()=]*):\s*(.*)$/))) line = m[2] // "Label: 2 + 2"
    const ctx = { vars, prev, find, usedSum: false, sum: () => block.reduce((a, b) => a + b, 0) }
    try {
      const tokens = tokenize(line, ctx)
      if (!tokens.some((t) => t.t === 'num')) {
        results.push(null)
        continue
      }
      const r = parse(tokens)
      const how = workings(tokens)
      if (r.pct) {
        results.push({ pct: r.v, how })
        continue
      }
      if (!Number.isFinite(r.v)) throw new Error('That number is too big')
      results.push({ v: r.v, sum: ctx.usedSum, how })
      if (!ctx.usedSum) block.push(r.v)
      prev = r.v
      if (name) vars.set(name, r.v)
    } catch (error) {
      results.push({ error: error.message })
    }
  }
  return { results, vars }
}

// ---------- colouring the text ----------
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const KEYWORDS = ['sum', 'total', 'prev', 'ans', 'of', 'off']

// HTML for the coloured copy that sits under the text box (everything escaped).
export function highlight(text, vars, find = () => null) {
  return `${text
    .split('\n')
    .map((line) => {
      const cm = line.indexOf('//')
      const code = cm >= 0 ? line.slice(0, cm) : line
      const rest = cm >= 0 ? `<span class="cm">${esc(line.slice(cm))}</span>` : ''
      const parts = code.split(/(@\[[^\]]*\]|\d[\d.,]*k?|[+\-−–*×/÷^()%=]|[a-zæøåé_][a-zæøåé_0-9]*)/i)
      return (
        parts
          .map((part) => {
            if (!part) return ''
            let m
            if ((m = part.match(/^@\[([^\]]*)\]$/))) {
              const ref = find(m[1])
              const kind = !ref || ref === 'several' ? 'bad' : ref.kind
              return `<span class="ref ${kind}"><span class="br">@[</span>${esc(m[1])}<span class="br">]</span></span>`
            }
            if (/^\d/.test(part)) return `<span class="n">${esc(part)}</span>`
            if (/^[+\-−–*×/÷^()%=]$/.test(part)) return `<span class="op">${esc(part)}</span>`
            const w = part.toLowerCase()
            if (KEYWORDS.includes(w)) return `<span class="kw">${esc(part)}</span>`
            if (vars.has(w)) return `<span class="var">${esc(part)}</span>`
            return esc(part)
          })
          .join('') + rest
      )
    })
    .join('\n')}\n`
}

// Where to add a clicked value: the end of the line the cursor is on, joined with " + "
// unless the line is empty or ends in an operator or bracket. Returns the new text and
// the cursor position after the added @[label].
export function appendToLine(text, caret, label) {
  const pos = Math.max(0, Math.min(caret ?? text.length, text.length))
  const lineEnd = text.indexOf('\n', pos) === -1 ? text.length : text.indexOf('\n', pos)
  const lineStart = text.lastIndexOf('\n', pos - 1) + 1
  const line = text.slice(lineStart, lineEnd)
  const join = !line.trim() ? '' : /[+\-−*×/÷(]\s*$/.test(line) ? (/\s$/.test(line) ? '' : ' ') : ' + '
  const token = `${join}@[${label}]`
  return { text: text.slice(0, lineEnd) + token + text.slice(lineEnd), caret: lineEnd + token.length }
}

// A first sheet that works with whatever accounts there are.
export function sampleSheet(refs) {
  const accounts = refs.list.filter((r) => r.kind === 'acct')
  const lines = ['Money in my accounts', `@[${accounts[0]?.label ?? 'All accounts'}]`]
  if (accounts.length > 2) lines.push(`@[${accounts[1].label}] + @[${accounts[2].label}]`)
  lines.push('', 'Saving for something', 'goal = 10.000', 'per month: goal / 6', '20% of goal', '')
  return lines.join('\n')
}
