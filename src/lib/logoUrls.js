// The built file for each logo name in logos.js. Vite only (not loaded by the tests).
const files = import.meta.glob(['../assets/pay/*.svg', '../assets/brands/*.svg'], { eager: true, query: '?url', import: 'default' })
const urls = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.match(/([^/]+)\.svg$/)[1], url]))

export const logoUrl = (name) => urls[name]
