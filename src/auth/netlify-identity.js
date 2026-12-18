// Browser auth adapter for Netlify Identity (see src/auth/index.js for the shape).
// @netlify/identity talks to /.netlify/identity on this site and keeps the sign-in in
// the nf_jwt / nf_refresh cookies, which the backend reads (server/auth/netlify-identity.js).
import {
  AUTH_EVENTS,
  acceptInvite,
  getSettings,
  getUser,
  handleAuthCallback,
  login,
  logout,
  onAuthChange,
  requestPasswordRecovery,
  signup,
  updateUser,
} from '@netlify/identity'
import { user } from './index.js'
import { browserJar, forgetIfBrowserClosed, remembers, setRemember } from './remember.js'

// Where the Identity library keeps the sign-in between visits (gotrue-js's key).
const forgetSavedSignIn = () => {
  localStorage.removeItem('gotrue.user')
  browserJar.drop('nf_jwt')
  browserJar.drop('nf_refresh')
}

const toUser = (u) =>
  u
    ? user({
        id: u.id, email: u.email, name: u.name, pictureUrl: u.pictureUrl, pendingEmail: u.pendingEmail,
        firstName: u.userMetadata?.first_name, lastName: u.userMetadata?.last_name,
      })
    : null
// First and last name as Identity keeps them; full_name ("Anne Marie Holm") for the rest.
const nameData = (firstName = '', lastName = '') => {
  const first = firstName.trim()
  const last = lastName.trim()
  return { first_name: first, last_name: last, full_name: [first, last].filter(Boolean).join(' ') }
}

// Identity's own messages are short but technical; say the usual ones plainly.
function plain(error, action) {
  const text = String(error?.message ?? '')
  const status = error?.status
  if (/invalid_grant|password invalid|no user found/i.test(text)) return new Error('That email and password do not match.')
  if (/email not confirmed/i.test(text)) return new Error('Please confirm your email first: open the link we sent you.')
  if (/already (been )?registered|already exists/i.test(text)) return new Error('There is already an account with that email. Try signing in.')
  if (/signups? not allowed|signup.*disabled/i.test(text)) return new Error('New accounts are by invitation only.')
  if (/password.*(short|length|least)/i.test(text)) return new Error('Please use a longer password.')
  if (/expired|invalid.*token|not found/i.test(text) && action === 'link') return new Error('That link has expired or was already used. Ask for a new one.')
  if (/no user is currently logged in/i.test(text)) return new Error('Your sign-in has run out. Sign out, sign in again, and try once more.')
  if (status === 404 || /^not found$/i.test(text)) return new Error('Sign-in is not switched on for this site yet (Netlify Identity).')
  if (status === 429) return new Error('Too many tries. Wait a few minutes and try again.')
  if (/failed to fetch|network/i.test(text)) return new Error('Could not reach the sign-in service. Check your connection and try again.')
  return new Error(text || 'Something went wrong while signing in.')
}
const wrap = (action, fn) => async (...args) => {
  try {
    return await fn(...args)
  } catch (error) {
    throw plain(error, action)
  }
}

let linkHandled = false
const KINDS = { oauth: 'signed-in', confirmation: 'confirmed', invite: 'invite', recovery: 'recovery', email_change: 'email-changed' }
const EVENTS = { [AUTH_EVENTS.LOGIN]: 'signed-in', [AUTH_EVENTS.LOGOUT]: 'signed-out', [AUTH_EVENTS.USER_UPDATED]: 'updated' }

export function netlifyIdentity() {
  // Before anything asks Identity who is signed in: someone who unticked "Remember me"
  // and has since closed the browser starts signed out.
  forgetIfBrowserClosed(localStorage, browserJar, forgetSavedSignIn)
  return {
    name: 'netlify-identity',
    signIn: true,

    async canSignUp() {
      try {
        // Only when Identity says so plainly (an odd answer means no).
        return (await getSettings()).disableSignup === false
      } catch {
        return false
      }
    },

    async handleLink() {
      if (linkHandled) return null
      linkHandled = true
      if (!/(^|&|#)(confirmation_token|recovery_token|invite_token|email_change_token|access_token)=/.test(location.hash)) return null
      try {
        const result = await handleAuthCallback()
        if (!result) return null
        return { kind: KINDS[result.type] ?? 'signed-in', token: result.token, user: toUser(result.user) }
      } catch (error) {
        history.replaceState(null, '', location.pathname + location.search) // don't try the same link again
        return { kind: 'error', message: plain(error, 'link').message }
      }
    },

    remembers: () => remembers(localStorage),

    signIn: wrap('sign-in', async (email, password, { remember = true } = {}) => {
      const signedIn = toUser(await login(email.trim(), password))
      setRemember(localStorage, browserJar, remember)
      return signedIn
    }),

    signUp: wrap('sign-up', async (email, password, { firstName, lastName } = {}) => {
      const named = (firstName ?? '').trim() || (lastName ?? '').trim()
      const created = await signup(email.trim(), password, named ? nameData(firstName, lastName) : undefined)
      return { user: toUser(created), confirm: !created.confirmedAt }
    }),

    signOut: wrap('sign-out', () => logout()),

    requestPasswordReset: wrap('reset', (email) => requestPasswordRecovery(email.trim())),

    acceptInvite: wrap('link', async (token, password) => toUser(await acceptInvite(token, password))),

    currentUser: async () => toUser(await getUser()),

    updateUser: wrap('update', async ({ firstName, lastName, email, password } = {}) => {
      const changes = {}
      if (firstName !== undefined || lastName !== undefined) changes.data = nameData(firstName, lastName)
      if (email) changes.email = email.trim()
      if (password) changes.password = password
      await getUser() // make sure the browser session is ready
      return toUser(await updateUser(changes))
    }),

    onChange(callback) {
      return onAuthChange((event, u) => {
        const kind = EVENTS[event]
        if (kind) callback(kind, toUser(u))
      })
    },
  }
}
