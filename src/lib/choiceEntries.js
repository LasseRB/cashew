// Your choices (categories, sorting, notes, names, colours, goals, bills …; see
// useStoredChoices.js) as separate entries, so they can be kept on the server one row
// each and shared between your devices. A change on one device then only touches the
// entries it changed, instead of replacing everything another device saved.
//
// An entry is { field, item, value }: `value` is JSON text, or null to delete it.
// Used by the app (src/composables/useChoicesSync.js) and the server (server/choices.js).

// One entry per key: { [item]: value }.
const MAPS = ['edits', 'names', 'notes', 'showFor', 'goals', 'bills', 'billFixes', 'billsStopped', 'subscriptions', 'pictures', 'cardDigits', 'colors.accounts', 'colors.categories', 'budget']
// One entry per list member, no value of its own.
const SETS = ['dismissed', 'notBills', 'billsHandled', 'budgetSkip']
// The whole value in one entry.
const WHOLE = ['categories', 'colors.custom', 'statsLayout']
// `saved`: one entry per saved payment, rebuilt in the order they were saved.
export const FIELDS = new Set([...MAPS, ...SETS, ...WHOLE, 'saved'])

export const MAX_ITEM = 300
export const MAX_VALUE = 8000 // a note is at most 2000 characters

const SEP = '\u0001'
export const entryKey = (field, item) => `${field}${SEP}${item}`
export const splitKey = (key) => {
  const i = key.indexOf(SEP)
  return { field: key.slice(0, i), item: key.slice(i + 1) }
}

const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj)
const savedItem = (mark) => `${mark.id}|${mark.savedAt}`

// choices → Map(entryKey → JSON text)
export function toEntries(choices) {
  const out = new Map()
  const put = (field, item, value) => {
    if (value === undefined || value === null) return
    const text = JSON.stringify(value)
    if (String(item).length <= MAX_ITEM && text.length <= MAX_VALUE) out.set(entryKey(field, String(item)), text)
  }
  for (const field of MAPS) for (const [item, value] of Object.entries(get(choices, field) ?? {})) put(field, item, value)
  for (const field of SETS) for (const item of get(choices, field) ?? []) put(field, item, 1)
  for (const field of WHOLE) put(field, '', get(choices, field))
  for (const mark of choices.saved ?? []) put('saved', savedItem(mark), mark)
  return out
}

// Writes entries back into the (reactive) choices object, replacing each field.
// Fields with no entries become empty, except the category list, which is kept.
export function applyEntries(choices, entries) {
  const byField = new Map()
  for (const [key, text] of entries) {
    const { field, item } = splitKey(key)
    if (!FIELDS.has(field)) continue
    let value
    try {
      value = JSON.parse(text)
    } catch {
      continue
    }
    if (!byField.has(field)) byField.set(field, [])
    byField.get(field).push([item, value])
  }
  const rows = (field) => byField.get(field) ?? []
  const setField = (path, value) => {
    const keys = path.split('.')
    const parent = keys.length > 1 ? choices[keys[0]] : choices
    parent[keys.at(-1)] = value
  }
  for (const field of MAPS) setField(field, Object.fromEntries(rows(field)))
  for (const field of SETS) setField(field, rows(field).map(([item]) => item))
  const whole = (field) => rows(field)[0]?.[1]
  if (Array.isArray(whole('categories'))) choices.categories.splice(0, choices.categories.length, ...whole('categories'))
  choices.colors.custom = Array.isArray(whole('colors.custom')) ? whole('colors.custom') : []
  choices.statsLayout = Array.isArray(whole('statsLayout')) ? whole('statsLayout') : null
  choices.saved = rows('saved')
    .map(([, mark]) => mark)
    .filter((m) => m && typeof m === 'object')
    .sort((a, b) => String(a.savedAt).localeCompare(String(b.savedAt)))
}

// What changed from `before` to `after` (both Maps from toEntries), as entries to send.
export function diffEntries(before, after) {
  const changes = []
  for (const [key, text] of after) if (before.get(key) !== text) changes.push({ ...splitKey(key), value: text })
  for (const key of before.keys()) if (!after.has(key)) changes.push({ ...splitKey(key), value: null })
  return changes
}

// The server's entries plus what only this browser has (its choices from before
// syncing). Where both have an entry the server's wins, except the category list:
// categories only this browser has are added at the end, so none go missing.
export function mergeEntries(server, local) {
  const merged = new Map(server)
  for (const [key, text] of local) if (!merged.has(key)) merged.set(key, text)
  const listKey = entryKey('categories', '')
  if (server.has(listKey) && local.has(listKey)) {
    try {
      const ours = JSON.parse(server.get(listKey))
      const extra = JSON.parse(local.get(listKey)).filter((c) => !ours.includes(c))
      if (extra.length) merged.set(listKey, JSON.stringify([...ours, ...extra]))
    } catch {
      // A damaged list: keep the server's.
    }
  }
  return merged
}

// Splits changes into batches whose JSON stays under `limit` characters (the server
// refuses larger requests).
export function batches(changes, limit = 9000) {
  const out = []
  let batch = []
  let size = 20
  for (const change of changes) {
    const len = JSON.stringify(change).length + 1
    if (batch.length && size + len > limit) {
      out.push(batch)
      batch = []
      size = 20
    }
    batch.push(change)
    size += len
  }
  if (batch.length) out.push(batch)
  return out
}

// Checks entries sent to the server. Returns an error message, or null when fine.
export function checkChanges(changes) {
  if (!Array.isArray(changes) || changes.length > 1000) return 'Send at most 1000 changes at a time.'
  for (const c of changes) {
    if (!c || !FIELDS.has(c.field)) return 'Unknown kind of choice.'
    if (typeof c.item !== 'string' || c.item.length > MAX_ITEM) return 'That choice has a name that is too long.'
    if (c.value === null) continue
    if (typeof c.value !== 'string' || c.value.length > MAX_VALUE) return 'That choice is too large.'
    try {
      JSON.parse(c.value)
    } catch {
      return 'That choice could not be read.'
    }
  }
  return null
}
