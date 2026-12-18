import { z } from 'zod'
import type { DataConfig } from '../../app/config/dataConfig'
import {
  AdminOperationError,
  callAdmin,
  mutateMembers,
  readMembers,
  type MembersPage,
  type MediaAction,
  type OnboardingAction,
  type TeamAction,
} from './adminOperations'

const membership = z.discriminatedUnion('state', [
  z.object({
    state: z.enum([
      'none',
      'invited',
      'inactive',
      'revoked',
      'mfa_required',
      'recover_mfa',
    ]),
  }),
  z.object({
    state: z.literal('active'),
    id: z.uuid(),
    role: z.enum(['owner', 'admin', 'operator']),
    permissions: z.array(
      z.enum(['members:read', 'audit:read', 'members:manage']),
    ),
  }),
])

export type Membership = z.infer<typeof membership>
export interface AdminCredential {
  userId: string
  token: string
  expiresAt: number
}

export interface AdminSessionAdapter {
  restore(): Promise<AdminCredential | null>
  subscribe(listener: (session: AdminCredential | null) => void): () => void
  signIn(
    email: string,
    password: string,
    captchaToken?: string,
  ): Promise<AdminCredential>
  signOut(): Promise<void>
  retire?(): void
  inspect(session: AdminCredential, signal: AbortSignal): Promise<Membership>
  dispose(): Promise<void>
  flows?: {
    factors(): Promise<{ verified: string[]; pending: string[] }>
    media(
      session: AdminCredential,
      action: MediaAction,
      signal: AbortSignal,
    ): Promise<unknown>
    enroll(
      replace?: string,
    ): Promise<{ id: string; qr: string; secret: string }>
    verify(id: string, code: string): Promise<void>
    members(
      session: AdminCredential,
      page: number,
      signal: AbortSignal,
    ): Promise<MembersPage>
    mutate(
      session: AdminCredential,
      action: TeamAction | OnboardingAction,
      signal: AbortSignal,
    ): Promise<void>
  }
}

export async function createAdminSessionAdapter(
  config: Extract<DataConfig, { mode: 'supabase' }>,
): Promise<AdminSessionAdapter> {
  const { createClient } = await import('@supabase/supabase-js')
  const storageKey = 'seul-admin-session'
  const storage = window.sessionStorage
  let writable = true
  let disposed = false
  let retiringSession: string | null = null
  const client = createClient(config.url, config.publishableKey, {
    global: {
      fetch: (input, init) => {
        const upstream =
          init?.signal ?? (input instanceof Request ? input.signal : undefined)
        const timeout = AbortSignal.timeout(12_000)
        return fetch(input, {
          ...init,
          signal: upstream ? AbortSignal.any([upstream, timeout]) : timeout,
        })
      },
    },
    auth: {
      storageKey,
      storage: {
        getItem: (key) =>
          key === storageKey && retiringSession !== null
            ? retiringSession
            : disposed
              ? null
              : storage.getItem(key),
        setItem: (key, value) => {
          if (writable && !disposed) storage.setItem(key, value)
        },
        removeItem: (key) => {
          if (!disposed) storage.removeItem(key)
        },
      },
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  })
  const fromSession = (
    session: Awaited<
      ReturnType<typeof client.auth.getSession>
    >['data']['session'],
  ): AdminCredential | null =>
    session?.expires_at && session.access_token && session.user.id
      ? {
          token: session.access_token,
          userId: session.user.id,
          expiresAt: session.expires_at * 1000,
        }
      : null

  function retire() {
    if (!writable) return
    writable = false
    retiringSession = storage.getItem(storageKey)
    storage.removeItem(storageKey)
  }

  return {
    async restore() {
      const { data, error } = await client.auth.getSession()
      if (
        error &&
        ![
          'refresh_token_not_found',
          'refresh_token_already_used',
          'session_not_found',
        ].includes(error.code ?? '')
      )
        throw error
      return fromSession(data.session)
    },
    subscribe(listener) {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION' || disposed || !writable) return
        try {
          const raw = storage.getItem(storageKey)
          const local = raw ? JSON.parse(raw) : null
          // Auth broadcasts across tabs even when persistence uses sessionStorage.
          // MFA events may omit expires_at even though the persisted session has it.
          if (local?.access_token === session?.access_token)
            listener(fromSession(local))
        } catch {
          listener(null)
        }
      })
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password, captchaToken) {
      writable = true
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
        options: { captchaToken },
      })
      const session = fromSession(data.session)
      if (error?.status === 429) throw new AdminOperationError(429)
      if (error?.code === 'captcha_failed')
        throw new AdminOperationError(400, 'captcha')
      if (error || !session) throw new Error('Inicio de sesión no disponible.')
      return session
    },
    retire,
    async signOut() {
      retire()
      try {
        const { error } = await client.auth.signOut({ scope: 'local' })
        if (error) throw error
      } finally {
        retiringSession = null
        if (!disposed) storage.removeItem(storageKey)
      }
    },
    async inspect(session, signal) {
      try {
        return membership.parse(
          await callAdmin(config, session, { action: 'self' }, signal),
        )
      } catch (error) {
        if (error instanceof AdminOperationError && error.status === 401)
          return { state: 'revoked' }
        if (error instanceof AdminOperationError && error.status === 403)
          return { state: 'none' }
        throw error
      }
    },
    flows: {
      media: (session, action, signal) =>
        callAdmin(config, session, action, signal),
      async factors() {
        const { data, error } = await client.auth.mfa.listFactors()
        if (error) throw error
        return {
          verified: data.totp.map((factor) => factor.id),
          pending: data.all
            .filter(
              (factor) =>
                factor.factor_type === 'totp' && factor.status === 'unverified',
            )
            .map((factor) => factor.id),
        }
      },
      async enroll(replace) {
        if (replace) {
          const { data, error } = await client.auth.mfa.listFactors()
          if (
            error ||
            !data.all.some(
              (factor) =>
                factor.id === replace &&
                factor.factor_type === 'totp' &&
                factor.status === 'unverified',
            )
          )
            throw new Error('Factor pendiente no disponible.')
          const removed = await client.auth.mfa.unenroll({ factorId: replace })
          if (removed.error) throw removed.error
        }
        const { data, error } = await client.auth.mfa.enroll({
          factorType: 'totp',
          issuer: 'SEÚL',
        })
        if (error) throw error
        const qr = data.totp.qr_code
        if (!qr.startsWith('data:image/svg+xml;utf-8,'))
          throw new Error('Configuración TOTP inválida.')
        const prefix = 'data:image/svg+xml;utf-8,'
        const svg = qr.slice(prefix.length)
        return {
          id: data.id,
          qr: prefix + (svg.includes('<') ? encodeURIComponent(svg) : svg),
          secret: data.totp.secret,
        }
      },
      async verify(id, code) {
        const { error } = await client.auth.mfa.challengeAndVerify({
          factorId: id,
          code,
        })
        if (error) throw error
      },
      members: (session, page, signal) =>
        readMembers(config, session, page, signal),
      mutate: (session, action, signal) =>
        mutateMembers(config, session, action, signal),
    },
    dispose() {
      disposed = true
      return client.auth.dispose()
    },
  }
}
