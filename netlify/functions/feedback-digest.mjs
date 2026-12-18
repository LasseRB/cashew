// Once a day: one email to whoever runs cashew (NOTIFY_EMAIL) with the notes left on the app
// since the last email, if there are any (server/feedback.js, feedbackDigest). Netlify runs it
// on the schedule below, in UTC: 07:00 is 8:00 in Copenhagen in winter, 9:00 in summer.
// It needs RESEND_API_KEY and NOTIFY_EMAIL (see api.mjs); without them it sends nothing.
import { feedbackDigest, storeFeedback } from '../../server/feedback.js'
import { noNotify } from '../../server/notify.js'
import { env, notifier, owners, storage } from '../setup.mjs'

export default async () => {
  const notify = notifier()
  if (notify === noNotify) {
    console.log('No email set up (RESEND_API_KEY, NOTIFY_EMAIL): no daily notes email.')
    return
  }
  const { store, feedback } = storage()
  const sent = await feedbackDigest({
    feedback: feedback ?? storeFeedback(store),
    store,
    notify,
    owners: owners(),
    appUrl: env('URL') || 'https://cashew-bank.netlify.app',
  })
  console.log(sent ? `Emailed ${sent} new notes.` : 'No new notes today.')
}

export const config = { schedule: '0 7 * * *' }
