import { getCurrentInstance, onUnmounted, watch } from 'vue'
import { applyEntries, batches, diffEntries, mergeEntries, toEntries } from '../lib/choiceEntries.js'

// Keeps your choices (sorting, notes, names, colours …) on the server, so all your
// devices see the same. The copy in this browser (useStoredChoices.js) stays, so the app
// opens at once and works if the server can't be reached; this brings it in step.
//
// - On opening: loads the server's choices. If this browser had choices of its own from
//   before (`hadLocal`), the ones the server lacks are added and sent (mergeEntries).
// - After each change: sends what changed, a moment later, one entry per choice.
// - When you come back to the app (another device may have changed things): loads again.
//
// `onRemote` runs after choices from the server were put in, to update what is shown.
// Returns { ready, flush, stop } (`ready` settles after the first load; for tests).
export function useChoicesSync(choices, { hadLocal, onRemote }) {
  let synced = null // the entries as the server has them; null until the first load
  let timer = 0
  let busy = null // the send or load running now
  let stopped = false

  async function request(method, body) {
    const res = await fetch('/api/choices', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      keepalive: method === 'POST', // still goes out if you close the app right after a change
    })
    if (res.status === 401 || res.status === 404) stopped = true // signed out, or an older server
    if (!res.ok) throw new Error(`choices: ${res.status}`)
    return res.json()
  }

  async function load(first) {
    const { entries } = await request('GET')
    const server = new Map(entries.map((e) => [`${e.field}\u0001${e.item}`, e.value]))
    const local = toEntries(choices)
    if (first && !hadLocal && !server.size) {
      // Nothing saved anywhere yet: this browser's starting choices are not sent until
      // you change something, so a new device never pushes them over your real ones.
      synced = local
      return
    }
    let wanted = server
    if (first && hadLocal) wanted = mergeEntries(server, local)
    else if (synced) {
      // Changes made here since the last send stay on top of what the server has.
      wanted = new Map(server)
      for (const c of diffEntries(synced, local)) {
        const key = `${c.field}\u0001${c.item}`
        if (c.value === null) wanted.delete(key)
        else wanted.set(key, c.value)
      }
    }
    synced = server // what differs from it is sent by the next send()
    applyEntries(choices, wanted)
    onRemote?.()
  }

  async function send() {
    if (stopped || !synced) return
    const now = toEntries(choices)
    const changes = diffEntries(synced, now)
    if (!changes.length) return
    for (const batch of batches(changes)) {
      await request('POST', { changes: batch })
      for (const c of batch) {
        const key = `${c.field}\u0001${c.item}`
        if (c.value === null) synced.delete(key)
        else synced.set(key, c.value)
      }
    }
  }

  // One thing at a time, so a load never undoes a change that is still being sent.
  function run(task) {
    busy = (busy ?? Promise.resolve()).then(task).catch((error) => {
      if (!stopped) console.warn('Could not sync your choices:', error.message)
    })
    return busy
  }
  const later = (ms = 800) => {
    clearTimeout(timer)
    timer = setTimeout(() => run(send), ms)
  }

  const ready = run(() => load(true)).then(() => run(send))
  const unwatch = watch(choices, () => later(), { deep: true })
  const retry = setInterval(() => synced && run(send), 30_000) // after a failed send
  function onVisible() {
    if (stopped) return
    if (document.visibilityState === 'hidden') {
      clearTimeout(timer)
      run(send)
    } else {
      run(send).then(() => run(() => load(false)))
    }
  }
  document.addEventListener('visibilitychange', onVisible)
  function stop() {
    unwatch()
    clearTimeout(timer)
    clearInterval(retry)
    document.removeEventListener('visibilitychange', onVisible)
  }
  if (getCurrentInstance()) onUnmounted(stop)
  return { ready, flush: () => run(send), reload: () => run(send).then(() => run(() => load(false))), stop }
}
