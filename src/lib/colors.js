// Colours you can give accounts and categories: the named ones below (values live
// in styles.css as --c-red and so on) or your own, saved as "#rrggbb".
export const COLORS = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink']

export const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)
export const isColor = (c) => COLORS.includes(c) || isHex(c)

export const colorName = (c) => {
  if (!c) return 'No colour'
  if (isHex(c)) return c.toUpperCase()
  return c[0].toUpperCase() + c.slice(1)
}

// A CSS colour for a saved value, or null for "no colour" (and anything unknown).
export function colorVar(c) {
  if (COLORS.includes(c)) return `var(--c-${c})`
  return isHex(c) ? c : null
}

// Hue 0–360, saturation and brightness 0–1, to "#rrggbb".
export function hsvToHex(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`
}

export function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max }
}
