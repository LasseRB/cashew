// Talks to the Enable Banking API. Every call is signed with your private key,
// which never leaves this machine and is never sent to the browser.
import { createSign } from 'node:crypto'

const API = 'https://api.enablebanking.com'

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

export function createClient({ appId, privateKey }) {
  // A short-lived JWT (RS256) identifies this application to Enable Banking.
  function token() {
    const now = Math.floor(Date.now() / 1000)
    const head = b64({ typ: 'JWT', alg: 'RS256', kid: appId })
    const body = b64({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 })
    const signature = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey, 'base64url')
    return `${head}.${body}.${signature}`
  }

  async function call(method, path, { body, psu } = {}) {
    const headers = { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }
    // Tells the bank you are present, so the request does not count as background access.
    if (psu?.ip) headers['Psu-Ip-Address'] = psu.ip
    if (psu?.userAgent) headers['Psu-User-Agent'] = psu.userAgent
    const res = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) })
    const text = await res.text()
    let json = {}
    try {
      json = text ? JSON.parse(text) : {}
    } catch {
      json = { message: text.slice(0, 200) }
    }
    if (!res.ok) {
      const error = new Error(json.message || json.error || `Enable Banking answered ${res.status}`)
      error.status = res.status
      error.detail = json
      throw error
    }
    return json
  }

  return {
    application: () => call('GET', '/application'),
    banks: (country) => call('GET', `/aspsps?country=${encodeURIComponent(country)}&psu_type=personal`),
    startAuth: ({ bank, state, redirectUrl, validUntil }) =>
      call('POST', '/auth', {
        body: {
          access: { valid_until: validUntil },
          aspsp: { name: bank.name, country: bank.country },
          state,
          redirect_url: redirectUrl,
          psu_type: 'personal',
        },
      }),
    createSession: (code) => call('POST', '/sessions', { body: { code } }),
    deleteSession: (id) => call('DELETE', `/sessions/${encodeURIComponent(id)}`),
    details: (uid, psu) => call('GET', `/accounts/${encodeURIComponent(uid)}/details`, { psu }),
    balances: (uid, psu) => call('GET', `/accounts/${encodeURIComponent(uid)}/balances`, { psu }),
    async transactions(uid, dateFrom, psu) {
      const all = []
      let key = null
      for (let page = 0; page < 50; page++) {
        const query = new URLSearchParams({ date_from: dateFrom })
        if (key) query.set('continuation_key', key)
        const res = await call('GET', `/accounts/${encodeURIComponent(uid)}/transactions?${query}`, { psu })
        all.push(...(res.transactions ?? []))
        key = res.continuation_key
        if (!key) break
      }
      return all
    },
  }
}
