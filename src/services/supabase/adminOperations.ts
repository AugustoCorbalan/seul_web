import { z } from 'zod'
import type { DataConfig } from '../../app/config/dataConfig'
import type { AdminCredential } from './adminSession'

export const memberRole = z.enum(['owner', 'admin', 'operator'])
const memberPage = z.object({
  items: z
    .array(
      z.object({
        id: z.uuid(),
        role: memberRole,
        status: z.enum(['invited', 'active', 'inactive', 'cancelled']),
        invitationEmail: z.string().nullable(),
      }),
    )
    .max(50),
  page: z.int(),
  pageSize: z.int(),
})
export type MembersPage = z.infer<typeof memberPage>
export type MediaAction =
  | { action: 'list_media'; page: number; pageSize: number }
  | { action: 'authorize_media_upload'; requestId: string }
  | {
      action:
        | 'media_status'
        | 'confirm_media_upload'
        | 'publish_media'
        | 'delete_media'
      intentId: string
    }
export type TeamAction =
  | {
      action: 'invite'
      email: string
      role: z.infer<typeof memberRole>
      requestId: string
    }
  | { action: 'resend'; targetId: string }
  | {
      action: 'cancel_invitation' | 'start_recovery'
      targetId: string
      requestId: string
    }
export type OnboardingAction =
  | {
      action: 'accept_invitation'
      targetId: string
      proof: string
      requestId: string
    }
  | { action: 'complete_recovery'; requestId: string }

export class AdminOperationError extends Error {
  constructor(
    readonly status: number,
    reason?: 'captcha',
  ) {
    super(
      reason === 'captcha'
        ? 'La verificación de seguridad fue rechazada. Completá un nuevo desafío.'
        : status === 429
          ? 'Demasiados intentos. Esperá antes de volver a intentar.'
          : status === 401
            ? 'La sesión ya no está autorizada.'
            : status === 403
              ? 'Operación denegada. Si requiere verificación reciente, verificá TOTP y volvé a iniciarla.'
              : status === 404 || status === 409 || status === 410
                ? 'La operación ya no está disponible o el enlace dejó de ser válido.'
                : 'No se pudo completar la operación. Volvé a intentar.',
    )
  }
}

export async function callAdmin(
  config: Extract<DataConfig, { mode: 'supabase' }>,
  session: AdminCredential,
  body:
    | { action: 'self' }
    | { action: 'members'; page: number; pageSize: number }
    | MediaAction
    | TeamAction
    | OnboardingAction,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(`${config.url}/functions/v1/admin`, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    headers: {
      apikey: config.publishableKey,
      Authorization: `Bearer ${session.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new AdminOperationError(response.status)
  }
  return response.json()
}

export async function readMembers(
  config: Extract<DataConfig, { mode: 'supabase' }>,
  session: AdminCredential,
  page: number,
  signal: AbortSignal,
) {
  const result = memberPage.parse(
    await callAdmin(
      config,
      session,
      { action: 'members', page, pageSize: 20 },
      signal,
    ),
  )
  if (
    result.page !== page ||
    result.pageSize !== 20 ||
    result.items.length > 20
  )
    throw new AdminOperationError(502)
  return result
}

export async function mutateMembers(
  config: Extract<DataConfig, { mode: 'supabase' }>,
  session: AdminCredential,
  operation: TeamAction | OnboardingAction,
  signal: AbortSignal,
) {
  const result = await callAdmin(config, session, operation, signal)
  switch (operation.action) {
    case 'invite':
    case 'resend':
      z.object({ invitationId: z.uuid(), delivered: z.literal(true) }).parse(
        result,
      )
      break
    case 'accept_invitation':
    case 'complete_recovery':
      z.object({ changed: z.boolean() }).parse(result)
      break
    default:
      z.object({ accepted: z.literal(true) }).parse(result)
  }
}
