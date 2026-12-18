// "Remember me" on the sign-in screen. Sign-in services usually keep you signed in for
// good (Netlify Identity keeps the sign-in in localStorage). When someone unticks it, we
// set a cookie with no end date, which the browser drops when it closes; at the next
// page load without that cookie, the adapter forgets the saved sign-in.
//
// Works on a `store` (localStorage-like) and a `jar` ({ get(name), set(name, value),
// drop(name) }) so it can be tested without a browser.

export const REMEMBER_KEY = 'lebank-remember' // '0': forget when the browser closes
export const ALIVE_COOKIE = 'lebank-alive' // there while this browser stays open

// The last choice, so the box starts the way it was left. Ticked unless unticked before.
export function remembers(store) {
  try {
    return store.getItem(REMEMBER_KEY) !== '0'
  } catch {
    return true
  }
}

// Call right after a sign-in.
export function setRemember(store, jar, remember) {
  try {
    if (remember) store.removeItem(REMEMBER_KEY)
    else store.setItem(REMEMBER_KEY, '0')
    if (!remember) jar.set(ALIVE_COOKIE, '1')
  } catch {
    // storage blocked: the service's own default (stay signed in) applies
  }
}

// Call once per page load, before the service reads its saved sign-in.
// Returns true when a sign-in was forgotten. `forget` clears the service's own copy.
export function forgetIfBrowserClosed(store, jar, forget) {
  try {
    if (store.getItem(REMEMBER_KEY) !== '0' || jar.get(ALIVE_COOKIE)) return false
    forget()
    jar.set(ALIVE_COOKIE, '1') // only once per browser session
    return true
  } catch {
    return false
  }
}

// The browser's cookies, as a jar.
export const browserJar = {
  get: (name) => new RegExp(`(?:^|; )${name}=([^;]*)`).exec(document.cookie)?.[1] ?? null,
  set: (name, value) => {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`
  },
  drop: (name) => {
    document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`
    document.cookie = `${name}=; path=/; secure; samesite=lax; expires=Thu, 01 Jan 1970 00:00:00 GMT`
  },
}
