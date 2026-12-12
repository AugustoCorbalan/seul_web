import { Buffer } from 'node:buffer'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

// GoTrue verifies the signature against its effective key set and checks the token.
// Claims are only read after that check. The public key is used as a gateway key.
export async function verifyAdminCredential(
  accessToken,
  { publishableKey, issuer, authUrl },
) {
  const parts = typeof accessToken === 'string' ? accessToken.split('.') : []
  if (parts.length !== 3 || accessToken.length > 16384 || !publishableKey)
    throw new Error('Credencial administrativa inválida')
  const response = await fetch(`${authUrl}/user`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Credencial administrativa inválida')
  const user = await response.json()
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  if (
    claims.iss !== issuer ||
    claims.aud !== 'authenticated' ||
    claims.role !== 'authenticated' ||
    claims.sub !== user.id ||
    !uuid.test(claims.sub) ||
    !uuid.test(claims.session_id) ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp <= Date.now() / 1000 ||
    !['aal1', 'aal2'].includes(claims.aal)
  )
    throw new Error('Credencial administrativa inválida')
  const totp = Array.isArray(claims.amr)
    ? claims.amr.find(
        ({ method, timestamp }) =>
          method === 'totp' && Number.isSafeInteger(timestamp),
      )
    : undefined
  return {
    subject: claims.sub,
    session: claims.session_id,
    aal: claims.aal,
    totpAt: totp?.timestamp ?? null,
    expiresAt: claims.exp,
  }
}

// Infrastructure-only worker. Reads factor IDs from the recovery already
// authorized in PostgreSQL, never from an HTTP request.
export async function reconcileMfaRecovery({
  authUrl,
  serviceKey,
  listFactors,
  targetId,
  requestId,
}) {
  if (!serviceKey || !uuid.test(targetId) || !uuid.test(requestId))
    throw new Error('Reconciliación administrativa inválida')
  for (const { user_id, factor_id } of await listFactors(targetId, requestId)) {
    if (!uuid.test(user_id) || !uuid.test(factor_id))
      throw new Error('Referencia Auth inválida')
    const response = await fetch(
      `${authUrl}/admin/users/${user_id}/factors/${factor_id}`,
      {
        method: 'DELETE',
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      },
    )
    if (!response.ok && response.status !== 404)
      throw new Error(
        `GoTrue rechazó la reconciliación MFA (${response.status})`,
      )
    await response.body?.cancel()
  }
  if ((await listFactors(targetId, requestId)).length)
    throw new Error('Todavía existen factores anteriores al corte')
}
