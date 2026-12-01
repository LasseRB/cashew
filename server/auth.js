// Login for the deployed app: one password (set as a server setting), and a signed
// cookie that keeps you signed in. Nothing here is stored in the browser except
// that cookie, which cannot be read by the page's scripts (HttpOnly).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const COOKIE = 'cashew_session'
const DAYS = 30

const digest = (text) => createHash('sha256').update(String(text)).digest()

// Compares in constant time, so the answer time gives nothing away.
export const passwordMatches = (given, expected) =>
  typeof given === 'string' && given.length > 0 && timingSafeEqual(digest(given), digest(expected))

const sign = (payload, secret) => createHmac('sha256', secret).update(payload).digest('base64url')

export function makeToken(secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ exp: now + DAYS * 86400_000 })).toString('base64url')
  return `${payload}.${sign(payload, secret)}`
}

export function tokenValid(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !token.includes('.')) return false
  const [payload, signature] = token.split('.')
  const expected = sign(payload, secret)
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > now
  } catch {
    return false
  }
}

export function readCookie(header, name = COOKIE) {
  for (const part of String(header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

export function sessionCookie(token, secure) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${secure ? '; Secure' : ''}`
}
export const clearCookie = (secure) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`
