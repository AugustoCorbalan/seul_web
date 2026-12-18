import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { Link, Navigate, Outlet, useLocation } from 'react-router'
import { dataConfig } from '../../services/browserData'
import { createAdminSessionAdapter } from '../../services/supabase/adminSession'
import { createAdminSessionStore } from './adminSessionStore'
import { AdminAuth, type AdminStore as Store } from './adminContext'
import { AdminOnboarding } from './AdminOnboarding'
import { forgetInvitation } from './adminCallbacks'
import { TurnstileChallenge } from './TurnstileChallenge'
import { useTurnstile } from './turnstile'
import './adminAuth.scss'

const destinations = ['/admin', '/admin/account', '/admin/team', '/admin/media']
const onboardingPaths = [
  '/admin/forgot-password',
  '/admin/reset-password',
  '/admin/accept-invitation',
  '/admin/mfa/setup',
  '/admin/mfa/verify',
]
const loopback = (host: string) =>
  ['127.0.0.1', 'localhost', '[::1]'].includes(host)

function Login({ store, message }: { store: Store; message?: string }) {
  const challenge = useTurnstile(
    dataConfig.mode === 'supabase' ? dataConfig.turnstileSiteKey : undefined,
  )
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const captchaToken = challenge.take()
    if (captchaToken === null) return
    void store.signIn(
      String(fields.get('email')),
      String(fields.get('password')),
      captchaToken,
    )
  }

  return (
    <>
      <h1>Iniciar sesión administrativa</h1>
      {message && <p role="alert">{message}</p>}
      <form className="admin-auth-form" onSubmit={submit}>
        <div>
          <label htmlFor="admin-email">Correo electrónico</label>
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="username"
            required
          />
        </div>
        <div>
          <label htmlFor="admin-password">Contraseña</label>
          <input
            id="admin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <TurnstileChallenge
          enabled={challenge.enabled}
          status={challenge.status}
          attach={challenge.attach}
          retry={challenge.retry}
        />
        <button
          type="submit"
          disabled={challenge.enabled && challenge.status !== 'ready'}
        >
          Ingresar
        </button>
      </form>
      <Link to="/admin/forgot-password">Recuperar contraseña</Link>
    </>
  )
}

export function AdminSessionBoundary({
  store,
  enabled,
}: {
  store: Store
  enabled: boolean
}) {
  const location = useLocation()
  const { pathname } = location
  const state = useSyncExternalStore(store.subscribe, store.snapshot)
  useEffect(() => store.start(enabled), [store, enabled])
  useEffect(() => store.setPath(pathname), [store, pathname])
  useEffect(() => {
    window.addEventListener('focus', store.recheck)
    return () => window.removeEventListener('focus', store.recheck)
  }, [store])

  if (enabled && onboardingPaths.includes(pathname)) {
    return (
      <main id="contenido" className="admin-main" tabIndex={-1}>
        <meta name="robots" content="noindex, nofollow" />
        <AdminOnboarding
          key={pathname}
          store={store}
          state={state}
          login={<Login store={store} />}
        />
        {['limited', 'denied', 'authorized'].includes(state.kind) && (
          <button
            type="button"
            onClick={() => {
              forgetInvitation()
              void store.signOut()
            }}
          >
            Cerrar sesión
          </button>
        )}
        <Link to="/">Volver a la tienda</Link>
      </main>
    )
  }

  if (state.kind === 'authorized' && state.path === pathname) {
    const canReadTeam =
      state.membership.role === 'owner' &&
      state.membership.permissions.includes('members:read')
    if (pathname === '/admin/login') {
      const from: unknown = location.state?.from
      const target =
        typeof from === 'string' &&
        destinations.includes(from) &&
        (from !== '/admin/team' || canReadTeam)
          ? from
          : '/admin'
      return <Navigate replace to={target} />
    }
    if (
      destinations.includes(pathname) &&
      (pathname !== '/admin/team' || canReadTeam)
    ) {
      return (
        <AdminAuth.Provider value={{ store, state }}>
          <QueryClientProvider key={state.scope} client={state.cache}>
            <Outlet />
          </QueryClientProvider>
        </AdminAuth.Provider>
      )
    }
  }

  if (
    (state.kind === 'signed_out' || state.kind === 'expired') &&
    pathname !== '/admin/login'
  ) {
    return (
      <Navigate
        replace
        to="/admin/login"
        state={{
          from: destinations.includes(pathname) ? pathname : '/admin',
          expired: state.kind === 'expired',
        }}
      />
    )
  }

  return (
    <main id="contenido" className="admin-main" tabIndex={-1}>
      <meta name="robots" content="noindex, nofollow" />
      {(state.kind === 'checking' ||
        (state.kind === 'authorized' && state.path !== pathname)) && (
        <p role="status">Verificando sesión…</p>
      )}
      {(state.kind === 'signed_out' || state.kind === 'expired') && (
        <Login
          store={store}
          message={
            state.kind === 'expired' || location.state?.expired
              ? 'La sesión venció.'
              : undefined
          }
        />
      )}
      {state.kind === 'unavailable' && (
        <p role="alert">
          La autenticación administrativa no está disponible en este entorno.
        </p>
      )}
      {state.kind === 'limited' && (
        <>
          <p role="status">
            {state.reason === 'invited'
              ? 'La invitación aún no está activada.'
              : state.reason === 'recover_mfa'
                ? 'La recuperación del segundo factor está pendiente.'
                : 'Se requiere verificar el segundo factor.'}
          </p>
          <Link
            to={
              state.reason === 'invited'
                ? '/admin/accept-invitation'
                : state.reason === 'recover_mfa'
                  ? '/admin/mfa/setup'
                  : '/admin/mfa/verify'
            }
          >
            Continuar
          </Link>
        </>
      )}
      {(state.kind === 'denied' ||
        (state.kind === 'authorized' && state.path === pathname)) && (
        <p role="alert">
          {state.kind === 'denied' && state.reason === 'revoked'
            ? 'La sesión ya no está autorizada.'
            : 'Acceso administrativo denegado.'}
        </p>
      )}
      {state.kind === 'error' &&
        (pathname === '/admin/login' ? (
          <Login store={store} message={state.message} />
        ) : (
          <>
            <p role="alert">{state.message}</p>
            {!state.logoutFailed && (
              <button type="button" onClick={store.recheck}>
                Reintentar
              </button>
            )}
          </>
        ))}
      {['limited', 'denied', 'authorized', 'error'].includes(state.kind) && (
        <div>
          <button
            type="button"
            onClick={() => {
              forgetInvitation()
              void store.signOut()
            }}
          >
            Cerrar sesión
          </button>
        </div>
      )}
      <Link to="/">Volver a la tienda</Link>
    </main>
  )
}

export function AdminBoundary() {
  const [store] = useState(() =>
    createAdminSessionStore(() => {
      if (dataConfig.mode !== 'supabase') throw new Error('Modo no disponible.')
      return createAdminSessionAdapter(dataConfig)
    }),
  )
  if (dataConfig.mode === 'mock') return <Outlet />
  const enabled =
    loopback(location.hostname) && loopback(new URL(dataConfig.url).hostname)
  return <AdminSessionBoundary store={store} enabled={enabled} />
}
