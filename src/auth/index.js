// Signing in, in the browser. The app only ever talks to an auth adapter with the
// shape below, so the sign-in service can be swapped without touching the screens.
// The backend says which one to use (`provider` in /api/status); its own half is in
// server/auth/.
//
//   {
//     name                                    same as the backend adapter's name
//     signIn: boolean                         false: nobody signs in here (local server)
//     canSignUp(): Promise<boolean>           may people make their own account?
//     handleLink(): Promise<Link | null>      reads a link from an email (confirm, invite,
//                                             password reset, new email) in the address
//                                             bar, once per page load
//     signIn(email, password, { remember }): Promise<User>
//                                             remember: false signs out when the browser
//                                             closes (default true: stay signed in)
//     remembers(): boolean                    the last "Remember me" choice, to start the box
//     signUp(email, password, { firstName, lastName }): Promise<{ user, confirm }>
//                                             confirm: true when an email must be confirmed first
//     signOut(): Promise<void>
//     requestPasswordReset(email): Promise<void>
//     acceptInvite(token, password): Promise<User>
//     currentUser(): Promise<User | null>
//     updateUser({ firstName?, lastName?, email?, password? }): Promise<User>
//                                             a new email waits until it is confirmed
//     onChange((event, user) => {}): () => void
//                                             event: 'signed-in' | 'signed-out' | 'updated'
//   }
//
//   User: { id, email, name, firstName, lastName, pictureUrl, pendingEmail }
//         name is the whole name; firstName and lastName when given apart
//   Link: { kind: 'signed-in' | 'confirmed' | 'invite' | 'recovery' | 'email-changed', token?, user? }
//         or { kind: 'error', message }
//
// Errors are thrown as Error with a message plain enough to show as it is.

export const user = ({ id, email = null, name = null, firstName = null, lastName = null, pictureUrl = null, pendingEmail = null }) => ({
  id: String(id),
  email: email || null,
  name: name || null,
  firstName: firstName || null,
  lastName: lastName || null,
  pictureUrl: pictureUrl || null,
  pendingEmail: pendingEmail || null,
})

// Sign-in off: the local server, where only this computer can reach the backend.
const nothing = () => Promise.reject(new Error('Sign-in is off here.'))
export const noSignIn = {
  name: 'none',
  signIn: false,
  canSignUp: async () => false,
  handleLink: async () => null,
  remembers: () => true,
  signIn: nothing,
  signUp: nothing,
  signOut: async () => {},
  requestPasswordReset: nothing,
  acceptInvite: nothing,
  currentUser: async () => null,
  updateUser: nothing,
  onChange: () => () => {},
}

// Each adapter is loaded only when the backend asks for it.
const adapters = {
  none: async () => noSignIn,
  'netlify-identity': async () => (await import('./netlify-identity.js')).netlifyIdentity(),
}

let current = null
// The adapter for this provider (loaded once). Unknown names fail loudly.
export async function loadAuth(name = 'none') {
  if (current?.name === name) return current
  const make = adapters[name]
  if (!make) throw new Error(`This version of cashew does not know the sign-in service "${name}".`)
  current = await make()
  return current
}
// The adapter loaded by loadAuth (the screens use this).
export const auth = () => current ?? noSignIn
