import test from 'node:test'
import assert from 'node:assert/strict'
import { appendToLine, createRefs, evaluate, highlight, money, parseNumber, refKey, refSpans, sampleSheet, searchRefs, snapOutOfRef } from '../src/lib/calculator.js'

const refs = createRefs({
  asOf: '2026-12-02',
  accounts: [
    { id: 'all', name: 'All accounts', balance: 60144.99 },
    { id: 'a', name: 'Everyday', number: '1234 0001234567', balance: 8412.35 },
    { id: 'b', name: 'Bills', balance: 14232.65 },
    { id: 'c', name: 'Savings', balance: 37500 },
  ],
  accountName: (id) => ({ a: 'Everyday', b: 'Bills', c: 'Savings' })[id] ?? id,
  transactions: [
    { id: 't1', date: '2026-11-28', account: 'a', name: 'Corner Supermarket', amount: -248 },
    { id: 't2', date: '2026-11-21', account: 'a', name: 'Corner Supermarket', amount: -368 },
    { id: 't3', date: '2026-11-01', account: 'b', name: 'Rent', amount: -9200 },
    { id: 't4', date: '2026-11-25', account: 'a', name: 'Salary', amount: 32239 },
    { id: 't5', date: '2025-11-25', account: 'a', name: 'Salary', amount: 30000 },
    { id: 't6', date: '2026-11-27', account: 'a', name: 'Café', amount: -40 },
    { id: 't7', date: '2026-11-27', account: 'a', name: 'Café', amount: -35 },
  ],
})
const values = (text) => evaluate(text, refs.find).results.map((r) => (r ? (r.v ?? r.pct ?? r.error) : null))

test('numbers: Danish and plain style, k, and money()', () => {
  assert.equal(parseNumber('1.234,50'), 1234.5)
  assert.equal(parseNumber('1.234'), 1234)
  assert.equal(parseNumber('1234.5'), 1234.5)
  assert.deepEqual(values('5k + 1.000,50'), [6000.5])
  assert.equal(money(-1234.5), '−1.234,50')
  assert.equal(money(50000), '50.000')
})

test('arithmetic, brackets, powers and x', () => {
  assert.deepEqual(values('2 + 3 * 4\n(2 + 3) * 4\n2 ^ 3 ^ 2\n3 x 4\n-5 + 2'), [14, 20, 512, 12, -3])
  assert.match(values('1 / 0')[0], /divide by zero/)
  assert.match(values('(1 + 2')[0], /closing bracket/)
})

test('percentages: of, off, + 10% and a bare percentage', () => {
  assert.deepEqual(values('20% of 200\n15% off 200\n500 + 10%\n500 - 10%\n12%'), [40, 170, 550, 450, 12])
})

test('accounts and payments by label, by unique name, and errors', () => {
  assert.equal(money(values('@[Everyday] + @[Bills]')[0]), '22.645')
  assert.deepEqual(values('@[Rent 1 Nov]\n@[rent]\n@[Salary 25 Nov 2025]'), [-9200, -9200, 30000])
  assert.match(values('@[Corner Supermarket]')[0], /Several payments.*add the date/)
  assert.match(values('@[Nope]')[0], /No account or payment/)
  // Same name on the same day: the older one gets #2.
  assert.deepEqual(values('@[Café 27 Nov] + @[Café 27 Nov #2]'), [-75])
  assert.equal(refs.labelForPayment('t2'), 'Corner Supermarket 21 Nov')
  assert.equal(refs.labelForAccount('all'), 'All accounts')
})

test('sum, prev, names, labels, comments and plain text', () => {
  const text = 'Money\n@[Everyday]\n100\nsum\n\ngoal = 50.000\ngoal - @[Savings]\nprev / 2\nPer month: goal / 5 // five months\njust some words'
  assert.deepEqual(values(text), [null, 8412.35, 100, 8512.35, null, 50000, 12500, 6250, 10000, null])
  assert.match(values('prev')[0], /no line above/)
  const { results } = evaluate('1\n2\nsum', refs.find)
  assert.equal(results[2].sum, true)
})

test('search puts accounts first and matches every word', () => {
  assert.equal(searchRefs(refs, '')[0].label, 'All accounts')
  assert.deepEqual(searchRefs(refs, 'corner 21').map((r) => r.label), ['Corner Supermarket 21 Nov'])
  assert.deepEqual(searchRefs(refs, 'bills').map((r) => r.label), ['Bills', 'Rent 1 Nov'])
})

test('clicked values go on the end of the current line', () => {
  assert.deepEqual(appendToLine('', 0, 'Bills'), { text: '@[Bills]', caret: 8 })
  assert.equal(appendToLine('a\n100\nb', 3, 'Bills').text, 'a\n100 + @[Bills]\nb')
  assert.equal(appendToLine('100 -', 5, 'Bills').text, '100 - @[Bills]')
  assert.equal(appendToLine('100 * ', 6, 'Bills').text, '100 * @[Bills]')
})

test('the coloured copy escapes text and marks refs', () => {
  const { vars } = evaluate('goal = 5', refs.find)
  const html = highlight('<b> @[Bills] @[Nope] goal // note', vars, refs.find)
  assert.match(html, /&lt;b&gt;/)
  assert.match(html, /class="ref acct"/)
  assert.match(html, /class="ref bad"/)
  assert.match(html, /class="var">goal/)
  assert.match(html, /class="cm">\/\/ note/)
})

test('the first sheet works with the accounts there are', () => {
  const results = evaluate(sampleSheet(refs), refs.find).results
  assert.ok(results.every((r) => !r?.error))
})

test('references are deleted whole, stepped over and never entered', () => {
  const t = 'x = @[All accounts] - @[Fælles Opsparing]'
  const [[a1, a2], [b1, b2]] = refSpans(t)
  assert.equal(t.slice(b1, b2), '@[Fælles Opsparing]')
  assert.deepEqual(refKey(t, 'Backspace', b2, b2), { from: b1, to: b2 }) // right after it
  assert.deepEqual(refKey(t, 'Backspace', b1 + 4, b1 + 4), { from: b1, to: b2 }) // inside it
  assert.equal(refKey(t, 'Backspace', b1, b1), null) // just before it: an ordinary key
  assert.deepEqual(refKey(t, 'Delete', a1, a1), { from: a1, to: a2 })
  assert.deepEqual(refKey(t, 'Delete', 2, a1 + 3), { from: 2, to: a2 }) // a selection takes the whole reference
  assert.equal(refKey(t, 'Delete', 0, 2), null)
  assert.deepEqual(refKey(t, 'ArrowLeft', b2, b2), { caret: b1 })
  assert.deepEqual(refKey(t, 'ArrowRight', b1, b1), { caret: b2 })
  assert.equal(refKey(t, 'ArrowRight', b2, b2), null)
  assert.equal(snapOutOfRef(t, a1 + 2), a1)
  assert.equal(snapOutOfRef(t, a2 - 1), a2)
  assert.equal(snapOutOfRef(t, 1), 1)
})

test('workings: names become their numbers, beside the result', () => {
  const find = (n) => ({ a: { value: 739 }, b: { value: -3783 } })[n] ?? null
  const how = (text) => evaluate(text, find).results.map((r) => r?.how ?? null)
  assert.deepEqual(how('@[a] + @[b]'), ['739 + (−3.783)'])
  assert.deepEqual(how('goal = 10.000\ngoal / 6\n20% of goal\n-goal + 5k\n(goal - @[b]) * 2'), [null, '10.000 ÷ 6', '20% of 10.000', '−10.000 + 5k', '(10.000 − (−3.783)) × 2'])
  // Nothing to swap, or it would only repeat the result.
  assert.deepEqual(how('12 + 3\n@[a]\nsum'), [null, null, null])
})
