// Moves rows smoothly when a list changes under you, e.g. new payments arriving from the
// bank: the rows already shown glide to their new place and new rows fade in, instead
// of everything jumping at once.
//
// Mark what should move with `data-glide="<a key unique on the page>"`. Marked things
// may sit inside each other (a day and its payments): each moves only by what its
// marked parent doesn't already move it by.
//
//   glide(() => { ...change the data... })
//
// The change is made at once; only the drawing is eased. Off when your system asks
// for less motion.
import { nextTick } from 'vue'

const DURATION = 450
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

const marked = () => document.querySelectorAll('[data-glide]')
const parentOf = (el) => el.parentElement?.closest('[data-glide]') ?? null

export async function glide(change) {
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (still || typeof document === 'undefined') {
    change()
    return
  }
  const before = new Map()
  for (const el of marked()) before.set(el.dataset.glide, el.getBoundingClientRect())
  change()
  await nextTick()

  const moves = new Map() // element: { x, y } it moved by on the page
  const added = []
  for (const el of marked()) {
    const was = before.get(el.dataset.glide)
    if (!was) {
      added.push(el)
      continue
    }
    const now = el.getBoundingClientRect()
    moves.set(el, { x: was.left - now.left, y: was.top - now.top })
  }
  for (const [el, move] of moves) {
    const parent = parentOf(el)
    const carried = (parent && moves.get(parent)) || { x: 0, y: 0 }
    const x = move.x - carried.x
    const y = move.y - carried.y
    if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) continue
    el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: DURATION, easing: EASE })
  }
  // New rows appear once the others have mostly made room. Inside a new day, only the
  // day itself fades in.
  for (const el of added) {
    if (added.includes(parentOf(el))) continue
    el.animate(
      [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }],
      { duration: 300, delay: DURATION * 0.45, easing: 'ease-out', fill: 'backwards' },
    )
  }
}
