// Pictures you choose for a payee (the round picture by a payment): one of the app's logos,
// or a picture you upload (a person, a shop). Kept in your choices under `pictures`, by the
// payee's name, so every payment with that name shows it. Plain logic, tested.
import { ICON_NAME } from './iconSearch.js'
import { SITE, guessSite } from './logoDev.js'
import { BRAND_CHOICES, brandLogo } from './logos.js'

// Uploaded pictures are made small (see shrinkImage.js) so one fits in a single choice.
export const PICTURE_SIZE = 96 // px, square
export const MAX_PICTURE = 7000 // characters of its data URL; a choice holds at most 8000

// The same payee however the bank writes it: lower case, spaces tidied.
export const payeeKey = (name) => String(name ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

const LOGOS = new Set(BRAND_CHOICES.map((b) => b.logo))
const smallImage = (image) =>
  typeof image === 'string' && image.length <= MAX_PICTURE && /^data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+$/i.test(image)

// A picture choice, checked, or null when it can't be used:
//   { logo }         one of the app's logos
//   { icon, image }  a logo from Dashboard Icons (named `icon`), kept small like an upload
//   { site, image? } a logo from Logo.dev (`site` is what was asked for, see logoDev.js),
//                    kept small like an upload when the browser could make it small
//   { image }        a small uploaded picture
export function cleanPicture(value) {
  if (value?.logo && LOGOS.has(value.logo)) return { logo: value.logo }
  if (value?.site != null) {
    if (!SITE.test(value.site)) return null
    if (value.image == null) return { site: value.site }
    return smallImage(value.image) ? { site: value.site, image: value.image } : null
  }
  if (!smallImage(value?.image)) return null
  if (value.icon != null) return ICON_NAME.test(value.icon) ? { icon: value.icon, image: value.image } : null
  return { image: value.image }
}

// Payees that are shops or companies: paid by card, wallet or Betalingsservice. MobilePay and
// plain transfers are often to people, whose names should not be looked up.
export function shopPayees(transactions = []) {
  const shops = new Set()
  for (const t of transactions) if (t.amount < 0 && t.method && t.method !== 'MobilePay') shops.add(payeeKey(t.name))
  return shops
}

// What a payee's round picture shows: your choice first, else a known service's logo, else
// (with `lookup`, when Logo.dev is set up) a guess at the shop's logo on Logo.dev, for a
// payee in `shops` (see shopPayees) or one whose bank text has a web address.
//   { logo, chosen }   one of the app's logos
//   { icon, image, chosen }  a logo you found in the picture window
//   { site, image?, chosen } a logo from Logo.dev: chosen, or guessed from the name
//   { image, chosen }  your uploaded picture
//   { letters: true, chosen } you chose letters; null when we know no logo (letters too)
export function pictureFor(name, pictures = {}, { lookup = false, shops } = {}) {
  const mine = pictures[payeeKey(name)]
  if (mine?.letters) return { letters: true, chosen: true }
  const clean = cleanPicture(mine)
  if (clean) return { ...clean, chosen: true }
  const logo = brandLogo(name)
  if (logo) return { logo, chosen: false }
  const site = lookup ? guessSite(name) : null
  if (!site || !(site.startsWith('domain:') || shops?.has(payeeKey(name)))) return null
  return { site, chosen: false }
}
