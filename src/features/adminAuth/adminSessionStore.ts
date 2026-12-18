import { QueryCache, QueryClient } from '@tanstack/react-query'
import type {
  AdminCredential,
  AdminSessionAdapter,
  Membership,
} from '../../services/supabase/adminSession'
import {
  AdminOperationError,
  type OnboardingAction,
  type MediaAction,
  type TeamAction,
} from '../../services/supabase/adminOperations'

export type AdminState =
  | { kind: 'checking' | 'signed_out' | 'expired' | 'unavailable' }
  | { kind: 'error'; message: string; logoutFailed?: boolean }
  | { kind: 'denied'; reason: 'none' | 'inactive' | 'revoked' }
  | { kind: 'limited'; reason: 'invited' | 'mfa_required' | 'recover_mfa' }
  | {
      kind: 'authorized'
      scope: number
      membership: Extract<Membership, { state: 'active' }>
      userId: string
      path: string
      cache: QueryClient
    }

export function createAdminSessionStore(
  load: () => Promise<AdminSessionAdapter>,
) {
  let state: AdminState = { kind: 'checking' }
  const listeners = new Set<() => void>()
  let lifecycle = 0
  let revision = 0
  let adapter: AdminSessionAdapter | undefined
  let session: AdminCredential | null = null
  let path = ''
  let blocked = false
  let busy = false
  let initialized = false
  let verification: Promise<void> | undefined
  let accessErrorChecked = false
  let stopAuth: (() => void) | undefined
  let expiry: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined
  let purge = Promise.resolve()
  const syntheticIntents = new Set<string>()

  function sessionScope(credential: AdminCredential | null) {
    if (!credential) return null
    try {
      const payload = credential.token
        .split('.')[1]
        .replaceAll('-', '+')
        .replaceAll('_', '/')
      const id: unknown = JSON.parse(atob(payload)).session_id
      return typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)
        ? `${credential.userId}:${id}`
        : null
    } catch {
      return null
    }
  }

  function publish(next: AdminState) {
    if (next.kind !== 'checking' && next.kind !== 'authorized')
      syntheticIntents.clear()
    const previous = state
    state = next
    if (
      previous.kind === 'authorized' &&
      (next.kind !== 'authorized' || previous.cache !== next.cache)
    ) {
      const cache = previous.cache
      const canceled = cache.cancelQueries()
      purge = Promise.all([purge, canceled]).then(() => cache.clear())
    }
    listeners.forEach((listener) => listener())
  }

  function stopPending() {
    revision++
    request?.abort()
    clearTimeout(expiry)
  }

  async function verify(next: AdminCredential | null) {
    if (!sessionScope(next) || sessionScope(next) !== sessionScope(session))
      syntheticIntents.clear()
    stopPending()
    session = next
    if (!next || !adapter) {
      publish({ kind: 'signed_out' })
      return
    }
    if (next.expiresAt <= Date.now()) {
      publish({ kind: 'expired' })
      return
    }
    const current = revision
    const checkedPath = path
    const transport = adapter
    const controller = new AbortController()
    request = controller
    expiry = setTimeout(() => {
      if (current === revision) {
        stopPending()
        publish({ kind: 'expired' })
      }
    }, next.expiresAt - Date.now())
    publish({ kind: 'checking' })
    try {
      await purge
      if (current !== revision) return
      const membership = await transport.inspect(next, controller.signal)
      if (current !== revision) return
      if (next.expiresAt <= Date.now()) {
        publish({ kind: 'expired' })
      } else if (membership.state === 'active') {
        const cache = new QueryClient({
          defaultOptions: { queries: { gcTime: 0, retry: false } },
          queryCache: new QueryCache({
            onError(error) {
              const status = (error as { status?: number } | null)?.status
              if (
                (status === 401 || status === 403) &&
                state.kind === 'authorized' &&
                state.cache === cache &&
                !accessErrorChecked
              ) {
                accessErrorChecked = true
                void verify(session)
              }
            },
          }),
        })
        publish({
          kind: 'authorized',
          scope: current,
          membership,
          userId: next.userId,
          path: checkedPath,
          cache,
        })
      } else if (
        membership.state === 'invited' ||
        membership.state === 'mfa_required' ||
        membership.state === 'recover_mfa'
      ) {
        publish({ kind: 'limited', reason: membership.state })
      } else {
        publish({ kind: 'denied', reason: membership.state })
      }
    } catch {
      if (current === revision)
        publish({
          kind: 'error',
          message: 'No se pudo verificar el acceso administrativo.',
        })
    }
  }

  async function restore(transport: AdminSessionAdapter) {
    stopPending()
    const current = revision
    publish({ kind: 'checking' })
    try {
      const restored = await transport.restore()
      if (current === revision) await verify(restored)
    } catch {
      if (current === revision)
        publish({ kind: 'error', message: 'No se pudo recuperar la sesión.' })
    }
  }

  function recheck() {
    if (!adapter || !initialized || busy || blocked) return
    accessErrorChecked = false
    if (session && session.expiresAt > Date.now()) void verify(session)
    else void restore(adapter)
  }

  async function runFlow<T>(
    run: (
      flows: NonNullable<AdminSessionAdapter['flows']>,
      credential: AdminCredential,
      signal: AbortSignal,
    ) => Promise<T>,
    signal?: AbortSignal,
  ) {
    const current = revision
    const flows = adapter?.flows
    const credential = session
    if (
      !flows ||
      !credential ||
      !request ||
      credential.expiresAt <= Date.now() ||
      (state.kind !== 'authorized' && state.kind !== 'limited')
    )
      throw new AdminOperationError(401)
    const combined = AbortSignal.any([
      request.signal,
      ...(signal ? [signal] : []),
    ])
    combined.throwIfAborted()
    try {
      const result = await run(flows, credential, combined)
      combined.throwIfAborted()
      if (current !== revision)
        throw new DOMException('Sesión modificada', 'AbortError')
      return result
    } catch (error) {
      if (
        current === revision &&
        error instanceof AdminOperationError &&
        error.status === 401
      )
        recheck()
      if (
        current === revision &&
        error instanceof AdminOperationError &&
        error.status === 403 &&
        state.kind === 'authorized'
      ) {
        const previous = state.membership
        const checked = await adapter
          ?.inspect(credential, combined)
          .catch(() => undefined)
        if (
          current === revision &&
          (checked?.state !== 'active' ||
            checked.id !== previous.id ||
            checked.role !== previous.role ||
            checked.permissions.join() !== previous.permissions.join())
        )
          recheck()
      }
      throw error
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => state,
    setPath(next: string) {
      if (next !== path) {
        path = next
        if (session) recheck()
      }
    },
    recheck,
    rememberSynthetic(intentId: string) {
      if (state.kind === 'authorized' && sessionScope(session))
        syntheticIntents.add(intentId)
    },
    isSynthetic(intentId: string) {
      return state.kind === 'authorized' && syntheticIntents.has(intentId)
    },
    media: (action: MediaAction, signal?: AbortSignal) =>
      runFlow(
        (flows, credential, combined) =>
          flows.media(credential, action, combined),
        signal,
      ),
    factors: (signal?: AbortSignal) =>
      runFlow((flows) => flows.factors(), signal),
    enrollFactor: (replace?: string) =>
      runFlow((flows) => flows.enroll(replace)),
    verifyFactor(id: string, code: string) {
      if (verification) return Promise.reject(new AdminOperationError(409))
      const pending = runFlow((flows) => flows.verify(id, code))
      verification = pending
      return pending.finally(() => {
        if (verification === pending) verification = undefined
      })
    },
    members: (page: number, signal: AbortSignal) =>
      runFlow(
        (flows, credential, combined) =>
          flows.members(credential, page, combined),
        signal,
      ),
    async mutate(action: TeamAction | OnboardingAction) {
      await runFlow((flows, credential, signal) =>
        flows.mutate(credential, action, signal),
      )
    },
    start(enabled: boolean) {
      const alive = ++lifecycle
      publish({ kind: enabled ? 'checking' : 'unavailable' })
      if (enabled)
        void Promise.resolve()
          .then(() => (alive === lifecycle ? load() : undefined))
          .then(async (transport) => {
            if (!transport) return
            if (alive !== lifecycle) {
              await transport.dispose()
              return
            }
            adapter = transport
            stopAuth = transport.subscribe((next) => {
              if (
                alive === lifecycle &&
                !blocked &&
                !busy &&
                (!next || session?.token !== next.token || !initialized)
              ) {
                accessErrorChecked = false
                void verify(next)
              }
            })
            initialized = true
            await restore(transport)
          })
          .catch(() => {
            if (alive === lifecycle) publish({ kind: 'unavailable' })
          })
      return () => {
        lifecycle++
        stopPending()
        stopAuth?.()
        void adapter?.dispose().catch(() => {})
        adapter = undefined
        session = null
        syntheticIntents.clear()
        initialized = false
        verification = undefined
        busy = false
        blocked = false
        accessErrorChecked = false
        publish({ kind: 'checking' })
      }
    },
    async signIn(email: string, password: string, captchaToken?: string) {
      if (!adapter || busy || verification) return
      const alive = lifecycle
      const transport = adapter
      busy = true
      blocked = false
      accessErrorChecked = false
      stopPending()
      publish({ kind: 'checking' })
      try {
        const next = await (captchaToken
          ? transport.signIn(email, password, captchaToken)
          : transport.signIn(email, password))
        if (alive === lifecycle) void verify(next)
      } catch (error) {
        if (alive === lifecycle)
          publish({
            kind: 'error',
            message:
              error instanceof AdminOperationError
                ? error.message
                : 'No se pudo iniciar sesión. Revisá los datos o volvé a intentar.',
          })
      } finally {
        if (alive === lifecycle) busy = false
      }
    },
    async signOut() {
      if (!adapter || busy) return
      const alive = lifecycle
      const transport = adapter
      const pending = verification
      busy = true
      blocked = true
      stopPending()
      session = null
      syntheticIntents.clear()
      publish({ kind: 'checking' })
      try {
        // The SDK persists the MFA response before notifying subscribers.
        // Keep the old credential blocked until its write settles, then revoke it.
        transport.retire?.()
        await pending?.catch(() => {})
        if (alive !== lifecycle) return
        await transport.signOut()
        await purge
        if (alive === lifecycle) publish({ kind: 'signed_out' })
      } catch {
        if (alive === lifecycle)
          publish({
            kind: 'error',
            logoutFailed: true,
            message:
              'Se retiró el acceso local. No se pudo confirmar el cierre de la sesión.',
          })
      } finally {
        if (alive === lifecycle) busy = false
      }
    },
  }
}
