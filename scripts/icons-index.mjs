// Makes src/data/dashboard-icons.json: the list of icons from Dashboard Icons
// (https://dashboardicons.com, github.com/homarr-labs/dashboard-icons, Apache-2.0) that the
// picture window searches. Only names, other names and kinds: the pictures themselves load
// from the CDN when you look at them. Run `npm run icons` to bring the list up to date.
import { writeFile } from 'node:fs/promises'

const CDN = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons'
const get = async (path) => {
  const res = await fetch(`${CDN}/${path}`)
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json()
}
const [meta, tree] = await Promise.all([get('metadata.json'), get('tree.json')])
const webp = new Set(tree.webp.map((f) => f.replace(/\.webp$/, '')))

// [name, other names joined by spaces, kinds joined by spaces]; light/dark/wordmark
// variants are left out, as they are the same brand.
const icons = Object.entries(meta)
  .filter(([name]) => webp.has(name))
  .map(([name, m]) => {
    const row = [name, (m.aliases ?? []).join(' '), (m.categories ?? []).join(' ').toLowerCase()]
    while (row.length > 1 && !row.at(-1)) row.pop()
    return row
  })
  .sort((a, b) => a[0].localeCompare(b[0]))

const file = new URL('../src/data/dashboard-icons.json', import.meta.url)
await writeFile(file, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), icons }) + '\n')
console.log(`${icons.length} icons written to src/data/dashboard-icons.json`)
