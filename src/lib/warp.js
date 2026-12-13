// Colours for the moving "warp" background (WarpBackground.vue, warpStill.js): five stops
// from the darkest to the lightest. Plain JavaScript, so it can be tested.
import { hexToHsv, hsvToHex, isHex } from './colors.js'

// Blue, light purple and faded pink: the sign-in screen and anything without its own colour
export const BRAND_WARP = ['#2f4bd6', '#8a9cf4', '#c9b8f6', '#f2c4d6', '#fbe4ec']

// How a month went, for the month review: cool blues when more came in than went out,
// warmer purples and pinks when more went out.
export const MOOD_WARP = {
  calm: ['#1f3fb8', '#4f7be8', '#9fc0f4', '#cfe0f7', '#f2f6fd'],
  busy: ['#6b2bc4', '#b06ee0', '#ee9cc0', '#f7c6b0', '#fde9dd'],
}

// The named colours (styles.css keeps them as oklch) as hex, for WebGL.
export const NAMED_HEX = {
  red: '#fb2c36', orange: '#ff6900', amber: '#fe9a00', green: '#00c950',
  teal: '#00bba7', blue: '#2b7fff', violet: '#8e51ff', pink: '#f6339a',
}

// An account's colour (a name, "#rrggbb" or null) as warp stops. The hue drifts a little
// towards the light end, as the brand colours go from blue through purple to pink.
export function warpPalette(color) {
  const hex = NAMED_HEX[color] ?? (isHex(color) ? color : null)
  if (!hex) return BRAND_WARP
  const { h, s } = hexToHsv(hex)
  const grey = s < 0.12 // a grey or near-white colour stays grey
  const sat = (x) => (grey ? x * 0.15 : x)
  return [
    hsvToHex(h, sat(0.82), 0.72),
    hsvToHex((h + 10) % 360, sat(0.55), 0.94),
    hsvToHex((h + 25) % 360, sat(0.3), 0.97),
    hsvToHex((h + 40) % 360, sat(0.17), 0.99),
    hsvToHex((h + 45) % 360, sat(0.07), 1),
  ]
}
