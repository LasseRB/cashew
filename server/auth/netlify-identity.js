// Auth adapter for Netlify Identity (see server/auth/index.js for the shape).
// Only works inside a Netlify Function: @netlify/identity reads the request's
// nf_jwt / nf_refresh cookies from the Netlify runtime, not from `req`.
import { getUser, refreshSession } from '@netlify/identity'
import { person } from './index.js'

export function netlifyIdentity() {
  return {
    name: 'netlify-identity',
    signIn: true,
    async userOf() {
      try {
        // The access token lasts an hour; swap it for a new one when it is (nearly) out,
        // so someone coming back the next day is still signed in. Sets the new cookies.
        await refreshSession()
      } catch (error) {
        console.warn('Could not refresh the sign-in:', error.message)
      }
      // Checks the token with Identity itself, so a forged cookie gets nobody in.
      const user = await getUser()
      if (!user) return null
      return person({
        id: user.id,
        email: user.email,
        name: user.name ?? user.userMetadata?.full_name,
        firstName: user.userMetadata?.first_name,
        lastName: user.userMetadata?.last_name,
        pictureUrl: user.pictureUrl,
      })
    },
  }
}
