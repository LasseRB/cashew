// Which logo files (in src/assets/pay and src/assets/brands, from card-logo.com) belong to
// a payment. Plain names only, so this runs in the tests; logoUrls.js turns them into files.

// How a payment was made -> its card or wallet logos. Visa/Dankort cards show both marks.
const METHOD_LOGOS = {
  Dankort: ['dankort'],
  'Visa/Dankort': ['visa', 'dankort'],
  Visa: ['visa'],
  Mastercard: ['mastercard'],
  Maestro: ['maestro'],
  MobilePay: ['mobilepay'],
  'Apple Pay': ['apple-pay'],
  'Google Pay': ['google-pay'],
  Betalingsservice: ['betalingsservice'],
}
export const methodLogos = (method) => METHOD_LOGOS[method] ?? []

// Services whose logo replaces the letters in a payment's round picture.
// Matched on the payment's name only: "Apple Pay" in the bank's text is how a shop was
// paid, not a payment to Apple.
const BRANDS = [
  [/\bnetflix/i, 'netflix'],
  [/\bspotify/i, 'spotify'],
  [/\byoutube/i, 'youtube'],
  [/\bdisney/i, 'disney-plus'],
  [/\bhbo\b/i, 'hbo-max'],
  [/\bviaplay/i, 'viaplay'],
  [/\bstorytel/i, 'storytel'],
  [/\baudible/i, 'audible'],
  [/\bapple[ .]com\b|\bicloud\b|\bitunes\b|^apple\b(?! ?pay)/i, 'apple'],
]
export const brandLogo = (name) => BRANDS.find(([pattern]) => pattern.test(name ?? ''))?.[1]
