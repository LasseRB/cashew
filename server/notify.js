// Emails to the person who runs cashew (for now: someone joined the waitlist). One adapter
// per email service, so the service can be swapped without touching the routes:
//   { name, send({ subject, text }): Promise<void> }   throws when the email was not sent

// No email service set up: nothing is sent.
export const noNotify = { name: 'none', send: async () => {} }

// Resend (resend.com). Without a domain of your own, the sender must stay
// onboarding@resend.dev, and Resend then only delivers to the email your Resend account
// was made with: enough for emails to yourself. Returns null when not set up.
export function resendNotify({ apiKey, to, from, fetch = globalThis.fetch }) {
  if (!apiKey || !to) return null
  return {
    name: 'resend',
    async send({ subject, text }) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: from || 'cashew <onboarding@resend.dev>', to: [to], subject, text }),
      })
      if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
    },
  }
}
