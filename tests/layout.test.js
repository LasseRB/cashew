import test from 'node:test'
import assert from 'node:assert/strict'
import { MIN_W, bottom, clampWidth, insertAt, merge, pack, readingOrder } from '../src/lib/layout.js'

const card = (id, x, w, h) => ({ id, x, w, h })

test('cards move up into the open space in their columns', () => {
  const placed = pack([card('a', 0, 12, 100), card('b', 0, 7, 300), card('c', 7, 5, 100), card('d', 7, 5, 100), card('e', 0, 12, 50)], 12, 10)
  const at = Object.fromEntries(placed.map((p) => [p.id, p]))
  assert.equal(at.b.top, 110)
  assert.equal(at.c.top, 110) // beside b, not under it
  assert.equal(at.d.top, 220) // under c
  assert.equal(at.e.top, 420) // under the taller of b and d
  assert.equal(bottom(placed, 10), 470)
})

test('a card dropped into a gap fills it', () => {
  // Left column is short, so a card moved there goes straight up under it.
  const placed = pack([card('left', 0, 6, 100), card('right', 6, 6, 400), card('moved', 0, 6, 80)], 12, 0)
  assert.equal(placed[2].top, 100)
})

test('columns and widths are kept inside the grid', () => {
  const [p] = pack([card('a', 10, 5, 10)], 12)
  assert.equal(p.col, 7)
  const [q] = pack([card('a', 7, 5, 10)], 1)
  assert.deepEqual([q.col, q.w], [0, 1])
})

test('a dragged card goes after cards above it and before cards below it', () => {
  const others = readingOrder([
    { id: 'top', top: 0, col: 0 }, { id: 'left', top: 100, col: 0 }, { id: 'right', top: 100, col: 7 }, { id: 'low', top: 500, col: 0 },
  ])
  assert.equal(insertAt(others, -40, 0), 0)
  assert.equal(insertAt(others, 104, 3), 2) // same line, between left and right
  assert.equal(insertAt(others, 300, 0), 3)
  assert.equal(insertAt(others, 900, 0), 4)
})

test('saved layouts survive cards being added or removed', () => {
  const defaults = [card('a', 0, 12, 0), card('b', 0, 7, 0), card('c', 7, 5, 0)]
  const merged = merge(defaults, [{ id: 'c', x: 0 }, { id: 'gone', x: 3 }, { id: 'a', x: 'bad' }])
  assert.deepEqual(merged.map((m) => [m.id, m.x, m.w]), [['c', 0, 5], ['a', 0, 12], ['b', 0, 7]])
  assert.deepEqual(merge(defaults, null).map((m) => m.id), ['a', 'b', 'c'])
})

test('saved widths are kept when they are sensible', () => {
  const defaults = [card('a', 0, 12, 0), card('b', 0, 7, 0)]
  const merged = merge(defaults, [{ id: 'b', x: 2, w: 10 }, { id: 'a', x: 0, w: 1 }])
  assert.deepEqual(merged.map((m) => [m.id, m.x, m.w]), [['b', 2, 10], ['a', 0, 12]])
})

test('resized widths snap to whole columns inside the grid', () => {
  assert.equal(clampWidth(6.4, 0, 12), 6)
  assert.equal(clampWidth(1, 0, 12), MIN_W)
  assert.equal(clampWidth(12, 7, 12), 5) // only 5 columns to the right edge
  assert.equal(clampWidth(4, 0, 1), 1)
})

test('a wider card pushes its neighbour down; a narrower one lets it back up', () => {
  const wide = pack([card('a', 0, 9, 100), card('b', 7, 5, 100)], 12, 0)
  assert.equal(wide[1].top, 100)
  const narrow = pack([card('a', 0, 7, 100), card('b', 7, 5, 100)], 12, 0)
  assert.equal(narrow[1].top, 0)
})
