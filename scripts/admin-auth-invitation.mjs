import { sendAdminInvitation } from '../supabase/functions/_shared/admin-invitation.mjs'
export { cancelAdminInvitation } from '../supabase/functions/_shared/admin-invitation.mjs'

export function sendLocalAdminInvitation(options) {
  return sendAdminInvitation({
    ...options,
    authUrl: 'http://127.0.0.1:54321/auth/v1',
    invitationRedirect: 'http://127.0.0.1:5173/admin/accept-invitation',
  })
}

export async function deliverLocalAdminInvitation({ recipient, link }) {
  if (!/^[a-z0-9.-]+@example\.test$/.test(recipient))
    throw new Error('Mailpit admite únicamente destinatarios sintéticos')
  const response = await fetch('http://127.0.0.1:54324/api/v1/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      From: { Email: 'seul@example.test' },
      To: [{ Email: recipient }],
      Subject: 'Incorporación administrativa SEÚL',
      Text: link,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok)
    throw new Error(`Mailpit rechazó el envío (${response.status})`)
  await response.body?.cancel()
}
