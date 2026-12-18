import type { DataConfig } from '../../app/config/dataConfig'
import { AdminOperationError } from './adminOperations'

export async function createPasswordRecovery(
  config: Extract<DataConfig, { mode: 'supabase' }>,
) {
  const { createClient } = await import('@supabase/supabase-js')
  const memory = new Map<string, string>()
  const namespace = 'seul-password-recovery-tab'
  const tab = sessionStorage.getItem(namespace) ?? crypto.randomUUID()
  sessionStorage.setItem(namespace, tab)
  let disposed = false
  const verifierKey = (key: string) => key.endsWith('-code-verifier')
  const auth = createClient(config.url, config.publishableKey, {
    auth: {
      storageKey: `${namespace}-${tab}`,
      detectSessionInUrl: false,
      autoRefreshToken: false,
      persistSession: true,
      flowType: 'pkce',
      storage: {
        getItem: (key) =>
          verifierKey(key)
            ? sessionStorage.getItem(key)
            : (memory.get(key) ?? null),
        setItem: (key, value) => {
          if (disposed) return
          if (verifierKey(key)) sessionStorage.setItem(key, value)
          else memory.set(key, value)
        },
        removeItem: (key) => {
          if (verifierKey(key)) sessionStorage.removeItem(key)
          else memory.delete(key)
        },
      },
    },
  }).auth
  let verified = false
  return {
    async request(email: string, captchaToken?: string) {
      // Keep provider outcomes indistinguishable to avoid disclosing accounts.
      const { error } = await auth.resetPasswordForEmail(email, {
        redirectTo: `${location.origin}/admin/reset-password`,
        captchaToken,
      })
      if (error?.code === 'captcha_failed')
        throw new AdminOperationError(400, 'captcha')
    },
    async update(code: string, password: string) {
      if (!verified) {
        let recoveryToken: string | undefined
        const {
          data: { subscription },
        } = auth.onAuthStateChange((event, session) => {
          if (event === 'PASSWORD_RECOVERY')
            recoveryToken = session?.access_token
        })
        try {
          const { data, error } = await auth.exchangeCodeForSession(code)
          if (
            error ||
            !data.session ||
            recoveryToken !== data.session.access_token
          )
            throw new Error('El enlace no es válido o ya se utilizó.')
          verified = true
        } finally {
          subscription.unsubscribe()
        }
      }
      if (disposed) throw new Error('Recuperación descartada.')
      const { error } = await auth.updateUser({ password })
      if (error)
        throw new Error(
          'No se pudo guardar la contraseña. Verificá los requisitos y volvé a intentar.',
        )
      verified = false
      await auth.signOut({ scope: 'local' }).catch(() => {})
      memory.clear()
    },
    async dispose() {
      disposed = true
      memory.clear()
      await auth.dispose()
    },
  }
}
