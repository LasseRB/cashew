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
  // Prime Video shows Amazon's own mark: the Prime Video wordmark is too wide for a circle.
  [/\bprime ?video|\bamazon ?prime/i, 'amazon'],
  [/\bamazon ?music/i, 'amazon-music'],
  [/\bamazon\b(?! ?pay)|\bamzn/i, 'amazon'],
  [/\bapple ?music/i, 'apple-music'],
  [/\bapple ?tv/i, 'apple-tv'],
  [/\bdr ?tv\b/i, 'drtv'],
  [/\bskyshowtime/i, 'skyshowtime'],
  [/\bpodimo/i, 'podimo'],
  [/\bbookbeat/i, 'bookbeat'],
  [/\btidal\b/i, 'tidal'],
  [/\bdeezer/i, 'deezer'],
  [/\bcrunchyroll/i, 'crunchyroll'],
  [/\bmubi\b/i, 'mubi'],
  [/\btwitch/i, 'twitch'],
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

// Every logo you can pick for a payee yourself (the picture picker), with its name.
export const BRAND_CHOICES = [
  ['amazon', 'Amazon'], ['prime-video', 'Prime Video'], ['amazon-music', 'Amazon Music'], ['apple', 'Apple'],
  ['apple-music', 'Apple Music'], ['apple-tv', 'Apple TV'], ['audible', 'Audible'], ['bookbeat', 'BookBeat'],
  ['crunchyroll', 'Crunchyroll'], ['deezer', 'Deezer'], ['disney-plus', 'Disney+'], ['drtv', 'DRTV'], ['hbo-max', 'HBO Max'],
  ['mubi', 'MUBI'], ['netflix', 'Netflix'], ['podimo', 'Podimo'], ['skyshowtime', 'SkyShowtime'], ['spotify', 'Spotify'],
  ['storytel', 'Storytel'], ['tidal', 'TIDAL'], ['twitch', 'Twitch'], ['viaplay', 'Viaplay'], ['youtube', 'YouTube'],
].map(([logo, label]) => ({ logo, label }))
