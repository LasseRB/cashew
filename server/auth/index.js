// Who is signed in, as the backend sees it. The routes in server/core.js only ever talk
// to an auth adapter with this shape, so the sign-in service can be swapped without
// touching them:
//
//   {
//     name:   'netlify-identity' | 'none' | …   sent to the app, which loads the matching
//                                               browser adapter (src/auth/)
//     signIn: true when people must sign in; false for 'none' (only on this computer)
//     async userOf(req) -> Person | null        the signed-in person, or null.
//                                               `req` is the plain request from core.js.
//   }
//
//   Person: { id, email, name, pictureUrl }     `id` is the sign-in service's own id and
//                                               must never change for that person.
//
// Adapters: netlifyIdentity() in ./netlify-identity.js (on Netlify), noSignIn() below
// (the local server). Write a new one next to them to move to another service; the
// browser side needs the same in src/auth/.

// name is the whole name; firstName and lastName are there when you gave them apart
// (account settings), as we can't tell which part of a name is which.
export const person = ({ id, email = null, name = null, firstName = null, lastName = null, pictureUrl = null }) => ({
  id: String(id),
  email: email || null,
  name: name || null,
  firstName: firstName || null,
  lastName: lastName || null,
  pictureUrl: pictureUrl || null,
})

// Sign-in off: everyone who reaches the server is the one local person. Only safe
// where nobody else can reach it (the local server listens on 127.0.0.1).
export function noSignIn() {
  const local = person({ id: 'local' })
  return { name: 'none', signIn: false, userOf: async () => local }
}
