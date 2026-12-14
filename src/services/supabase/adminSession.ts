import { z } from 'zod'
import type { DataConfig } from '../../app/config/dataConfig'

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
  signIn(email: string, password: string): Promise<AdminCredential>
  signOut(): Promise<void>
  inspect(session: AdminCredential, signal: AbortSignal): Promise<Membership>
  dispose(): Promise<void>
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
        const next = fromSession(session)
        try {
          const raw = storage.getItem(storageKey)
          const localToken = raw ? JSON.parse(raw)?.access_token : undefined
          // Auth broadcasts across tabs even when persistence uses sessionStorage.
          if (localToken === next?.token) listener(next)
        } catch {
          listener(null)
        }
      })
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      writable = true
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      })
      const session = fromSession(data.session)
      if (error || !session) throw new Error('Inicio de sesión no disponible.')
      return session
    },
    async signOut() {
      writable = false
      retiringSession = storage.getItem(storageKey)
      storage.removeItem(storageKey)
      try {
        const { error } = await client.auth.signOut({ scope: 'local' })
        if (error) throw error
      } finally {
        retiringSession = null
        if (!disposed) storage.removeItem(storageKey)
      }
    },
    async inspect(session, signal) {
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
        body: JSON.stringify({ action: 'self' }),
      })
      if (response.status === 401) return { state: 'revoked' }
      if (response.status === 403) return { state: 'none' }
      if (!response.ok) throw new Error('Autorización no disponible.')
      return membership.parse(await response.json())
    },
    dispose() {
      disposed = true
      return client.auth.dispose()
    },
  }
}
