// Where a note on the app was left, and finding that spot again (FeedbackLayer.vue).
// A note remembers the element pointed at (a CSS selector), where in it (dx, dy from 0 to 1),
// and, in case that element is gone, the spot itself (x across the window from 0 to 1, y in
// pixels down the page).

const PAGES = { latest: 'Latest', payments: 'Payments', stats: 'Statistics', saved: 'Saved', budget: 'Budget' }

// "Bills, Everyday" for a note's page.
export function pageLabel({ mode, part, accountName }) {
  const page = mode === 'bills' ? (part === 'subscriptions' ? 'Subscriptions' : 'Bills') : PAGES[mode] ?? 'the app'
  return accountName ? `${page}, ${accountName}` : page
}

// A selector that finds `el` again: up from it to the nearest element with an id (or a
// payment), with the place among its siblings of the same kind at each step.
export function selectorFor(el) {
  const steps = []
  for (let node = el; node && node.nodeType === 1 && node !== document.body; node = node.parentElement) {
    if (node.id && !/^\d/.test(node.id) && document.querySelectorAll(`#${CSS.escape(node.id)}`).length === 1) {
      steps.unshift(`#${CSS.escape(node.id)}`)
      return steps.join(' > ')
    }
    if (node.dataset?.payment) {
      steps.unshift(`[data-payment="${CSS.escape(node.dataset.payment)}"]`)
      return steps.join(' > ')
    }
    const tag = node.localName
    const same = node.parentElement ? [...node.parentElement.children].filter((c) => c.localName === tag) : [node]
    steps.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag)
  }
  return `body > ${steps.join(' > ')}`
}

// The element a click means: not a piece of an icon, but the icon's own element.
export function pointedAt(el) {
  const svg = el?.closest?.('svg')
  return svg?.parentElement ?? el
}

// A short text for what was pointed at ("Coming up", "Netto 125,00 kr"), so a note makes
// sense even when the spot can't be found again.
export function targetText(el) {
  const near = el.closest('button, a, label, h1, h2, h3, h4, li, th, td, [data-payment], section, article') ?? el
  const text = (near.getAttribute('aria-label') || near.innerText || near.textContent || '').replace(/\s+/g, ' ').trim()
  return text.length > 120 ? `${text.slice(0, 119)}…` : text
}

// The anchor for a click at (x, y) in the window on `el`.
export function anchorAt(el, x, y) {
  const r = el.getBoundingClientRect()
  return {
    selector: selectorFor(el),
    dx: r.width ? (x - r.left) / r.width : 0,
    dy: r.height ? (y - r.top) / r.height : 0,
    x: x / window.innerWidth,
    y: y + window.scrollY,
  }
}

// Where a note's spot is in the window now: { x, y, found } (found: its element is there).
export function locate(anchor) {
  let el = null
  try {
    el = anchor.selector ? document.querySelector(anchor.selector) : null
  } catch {
    // A selector this browser doesn't understand: use the spot.
  }
  const r = el?.getBoundingClientRect()
  if (r && (r.width || r.height)) return { x: r.left + anchor.dx * r.width, y: r.top + anchor.dy * r.height, found: true }
  return { x: anchor.x * window.innerWidth, y: anchor.y - window.scrollY, found: false }
}
