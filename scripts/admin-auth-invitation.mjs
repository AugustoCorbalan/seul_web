import { createHash, randomBytes } from 'node:crypto'

const authUrl = 'http://127.0.0.1:54321/auth/v1'
const invitationRedirect = 'http://127.0.0.1:5173/admin/accept-invitation'

// Local privileged adapter. The caller commits each SQL operation separately.
export async function sendLocalAdminInvitation({
  secretKey,
  prepare,
  bind,
  issueProof,
  deliver,
}) {
  if (!secretKey) throw new Error('Se requiere una clave privilegiada local')
  const headers = {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    'Content-Type': 'application/json',
  }
  const request = (path, body) =>
    fetch(`${authUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })

  let intent = await prepare()
  if (!intent.identity_id) {
    // Only create can attach trusted metadata. Never attach it to an existing user.
    const response = await request('/admin/users', {
      id: intent.id,
      email: intent.recipient,
      email_confirm: false,
      app_metadata: { seul_invitation_id: intent.id },
    })
    if (!response.ok && ![422, 409].includes(response.status)) {
      throw new Error(`Auth rechazó la creación (${response.status})`)
    }
    await response.body?.cancel()
    // Also handles a competing creation. UUID and app_metadata are checked by SQL.
    intent = await prepare()
  }
  if (!intent.identity_id)
    throw new Error('No se pudo reconciliar la identidad')
  await bind(intent.identity_id)
  intent = await prepare()
  const proof = randomBytes(32).toString('hex')
  const hash = createHash('sha256')
    .update(`${intent.id}:${proof}`)
    .digest('hex')
  await issueProof(hash)
  await prepare()
  await deliver({
    recipient: intent.recipient,
    link: `${invitationRedirect}#${new URLSearchParams({ invitation: intent.id, proof })}`,
  })
  return 'sent'
}

export async function cancelAdminInvitation({ cancel, finish }) {
  const changed = await cancel()
  await finish()
  return changed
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
