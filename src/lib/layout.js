// Card layout for the statistics view. Cards come in an order, each with a
// column `x` and a width `w` on a grid of `cols` columns, and a measured height.
// Each card moves up into the first open space in its columns, so gaps fill
// themselves ("skyline" packing). Plain functions, so they can be tested.

export function pack(cards, cols, gap = 16) {
  const sky = Array(cols).fill(0) // where each column is free from
  return cards.map((c) => {
    const w = Math.max(1, Math.min(c.w, cols))
    const col = Math.max(0, Math.min(c.x, cols - w))
    const top = Math.max(...sky.slice(col, col + w))
    for (let i = col; i < col + w; i++) sky[i] = top + c.h + gap
    return { id: c.id, col, w, top, h: c.h }
  })
}

// The height of a packed layout.
export const bottom = (placed, gap = 16) => Math.max(0, ...placed.map((p) => p.top + p.h + gap)) - gap

// Placed cards in reading order: top to bottom, then left to right.
export const readingOrder = (placed) => [...placed].sort((a, b) => a.top - b.top || a.col - b.col)

// Where a dragged card goes among the others (in reading order): after every
// card that starts above it, and after cards on its line that start to its left.
export function insertAt(others, top, col, slack = 12) {
  return others.filter((o) => o.top < top - slack || (Math.abs(o.top - top) <= slack && o.col < col)).length
}

// The narrowest a card can be, in columns out of 12.
export const MIN_W = 3

// A new width for a card that starts in column `col`: whole columns, at least
// MIN_W and no wider than the space to the right edge.
export const clampWidth = (w, col, cols) => Math.max(Math.min(MIN_W, cols), Math.min(Math.round(w), cols - col))

// The saved order, columns and widths, matched to the cards that exist now:
// unknown saved cards are dropped and new cards keep their default place at the end.
export function merge(defaults, saved) {
  const byId = new Map(defaults.map((d) => [d.id, d]))
  const ok = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
  const kept = (Array.isArray(saved) ? saved : [])
    .filter((s) => s && byId.has(s.id))
    .map((s) => {
      const d = byId.get(s.id)
      return { ...d, x: ok(s.x, 0, 11) ? s.x : d.x, w: ok(s.w, MIN_W, 12) ? s.w : d.w }
    })
  const seen = new Set(kept.map((k) => k.id))
  return [...kept, ...defaults.filter((d) => !seen.has(d.id))]
}
