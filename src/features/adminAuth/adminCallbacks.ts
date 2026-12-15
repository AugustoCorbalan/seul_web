import { z } from 'zod'

const invitation = z.object({
  targetId: z.uuid(),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
})
const recovery = z.object({ code: z.uuid() })
const expiry = z.int().positive()
const stored = invitation.extend({ until: expiry })
const invitationKey = 'seul-invitation-intent'

export function parseInvitation(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (
    params.size !== 2 ||
    params.getAll('invitation').length !== 1 ||
    params.getAll('proof').length !== 1
  )
    return null
  const result = invitation.safeParse({
    targetId: params.get('invitation'),
    proof: params.get('proof'),
  })
  return result.success ? result.data : null
}

export function parseRecovery(search: string, hash: string) {
  if (hash) return null
  const params = new URLSearchParams(search)
  if (params.size !== 1 || params.getAll('code').length !== 1) return null
  const result = recovery.safeParse({ code: params.get('code') })
  return result.success ? result.data : null
}

export function rememberInvitation(
  intent: NonNullable<ReturnType<typeof parseInvitation>>,
) {
  sessionStorage.setItem(
    invitationKey,
    JSON.stringify({ ...intent, until: Date.now() + 60 * 60 * 1000 }),
  )
}

export function forgetInvitation() {
  sessionStorage.removeItem(invitationKey)
}

export function currentInvitation() {
  try {
    const result = stored.safeParse(
      JSON.parse(sessionStorage.getItem(invitationKey) ?? 'null'),
    )
    if (result.success && result.data.until > Date.now()) return result.data
  } catch {
    /* Invalid local data has no authority. */
  }
  forgetInvitation()
  return null
}
