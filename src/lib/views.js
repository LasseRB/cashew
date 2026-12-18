// The view tabs, in the order the header shows them. Two groups: the everyday views,
// then Statistics and Saved set apart. Page switches slide in this order too.
export const VIEW_GROUPS = [
  [
    { mode: 'latest', label: 'Latest', icon: 'clock' },
    { mode: 'payments', label: 'Payments', icon: 'list' },
    { mode: 'bills', label: 'Bills & subscriptions', short: 'Bills', icon: 'bill' },
  ],
  [
    { mode: 'stats', label: 'Statistics', icon: 'chart' },
    { mode: 'budget', label: 'Budget', icon: 'budget' },
    { mode: 'saved', label: 'Saved', icon: 'bookmark' },
  ],
]

const ORDER = VIEW_GROUPS.flat().map((t) => t.mode)

// 1 when `to` sits right of `from` in the tabs, -1 when left, 0 when the same or unknown.
export function viewStep(from, to) {
  const a = ORDER.indexOf(from)
  const b = ORDER.indexOf(to)
  return a < 0 || b < 0 ? 0 : Math.sign(b - a)
}
