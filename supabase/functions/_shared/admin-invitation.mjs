import { createHash, randomBytes } from 'node:crypto'

// Local privileged adapter. The caller commits each SQL operation separately.
export async function sendAdminInvitation({
  authUrl,
  invitationRedirect,
  secretKey,
  prepare,
  bind,
  issueProof,
  deliver,
}) {
  if (!secretKey) throw new Error('Se requiere una clave privilegiada')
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
