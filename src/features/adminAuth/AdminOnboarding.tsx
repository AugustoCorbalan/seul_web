import { useEffect, useRef, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { Link, useLocation, useNavigate } from 'react-router'
import {
  currentInvitation,
  forgetInvitation,
  parseInvitation,
  rememberInvitation,
} from './adminCallbacks'
import type { AdminStore } from './adminContext'
import { useAdminForm } from './adminFormState'
import { RequestPassword, ResetPassword } from './PasswordPages'
import { TotpForm } from './TotpForm'

export function AdminOnboarding({
  store,
  state,
  login,
}: {
  store: AdminStore
  state: ReturnType<AdminStore['snapshot']>
  login: ReactNode
}) {
  const { pathname, search, hash, state: navigationState } = useLocation()
  const navigate = useNavigate()
  const [intent, setIntent] = useState(currentInvitation)
  const requestId = useRef<string | undefined>(undefined)
  const { run, error, pending, alive } = useAdminForm()
  useEffect(() => {
    if (pathname !== '/admin/accept-invitation' || (!hash && !search)) return
    const parsed = !search && parseInvitation(hash)
    requestId.current = undefined
    if (parsed) rememberInvitation(parsed)
    else forgetInvitation()
    void navigate(pathname, { replace: true })
  }, [hash, search, pathname, navigate])
  useEffect(() => {
    // Replace the local intent only after sensitive parameters leave the URL.
    if (pathname === '/admin/accept-invitation' && !hash && !search) {
      const read = setTimeout(() => setIntent(currentInvitation()), 0)
      return () => clearTimeout(read)
    }
  }, [pathname, hash, search])

  if (pathname === '/admin/forgot-password') return <RequestPassword />
  if (pathname === '/admin/reset-password') return <ResetPassword />
  if (pathname === '/admin/accept-invitation' && (hash || search))
    return <p role="status">Preparando invitación…</p>
  if (state.kind === 'checking') return <p role="status">Verificando sesión…</p>
  if (state.kind === 'authorized' && pathname !== '/admin/mfa/verify')
    return <Link to="/admin">Ir al panel</Link>

  function finish(recoveryId?: string) {
    void run(async () => {
      requestId.current ??= crypto.randomUUID()
      if (state.kind !== 'limited') return
      if (state.reason === 'invited') {
        const current = currentInvitation()
        if (!current) throw new Error('Falta la invitación.')
        await store.mutate({
          action: 'accept_invitation',
          targetId: current.targetId,
          proof: current.proof,
          requestId: requestId.current,
        })
        forgetInvitation()
      } else if (state.reason === 'recover_mfa') {
        const reference = z.uuid().safeParse(recoveryId?.trim())
        if (!reference.success) throw new Error('Referencia inválida.')
        await store.mutate({
          action: 'complete_recovery',
          requestId: reference.data,
        })
      } else return
      if (alive.current) {
        store.recheck()
        void navigate('/admin', { replace: true })
      }
    }, 'No se pudo completar la incorporación o recuperación. Revisá el enlace y la verificación TOTP.')
  }

  if (pathname === '/admin/accept-invitation') {
    if (!intent)
      return (
        <>
          <h1>Invitación no disponible</h1>
          <p>Solicitá un enlace vigente a la persona responsable.</p>
        </>
      )
    if (state.kind === 'signed_out' || state.kind === 'expired')
      return navigationState?.login ? (
        <>
          {login}
          <Link to={pathname} replace>
            Configurar contraseña
          </Link>
        </>
      ) : (
        <RequestPassword invitation />
      )
    if (state.kind === 'limited' && state.reason === 'invited')
      return (
        <>
          <h1>Aceptar invitación</h1>
          <p>Verificá tu autenticador antes de aceptar la invitación.</p>
          <Link to="/admin/mfa/setup">Configurar o verificar TOTP</Link>
          <button type="button" disabled={pending} onClick={() => finish()}>
            Aceptar invitación
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      )
  }
  if (
    state.kind === 'limited' ||
    (state.kind === 'authorized' && pathname === '/admin/mfa/verify')
  )
    return (
      <>
        <h1>
          {pathname.endsWith('/setup')
            ? 'Configurar autenticador TOTP'
            : 'Verificar autenticador TOTP'}
        </h1>
        <TotpForm store={store} allowSetup={pathname.endsWith('/setup')} />
        {state.kind === 'limited' && state.reason === 'invited' && (
          <Link to="/admin/accept-invitation">Continuar a la invitación</Link>
        )}
        {state.kind === 'limited' && state.reason === 'recover_mfa' && (
          <form
            className="admin-auth-form"
            onSubmit={(event) => {
              event.preventDefault()
              finish(
                String(new FormData(event.currentTarget).get('recoveryId')),
              )
            }}
          >
            <label>
              Referencia de recuperación
              <input name="recoveryId" maxLength={36} required />
            </label>
            <button type="submit" disabled={pending}>
              Completar recuperación de MFA
            </button>
          </form>
        )}
        {state.kind === 'authorized' &&
          (navigationState?.returnTo === '/admin/media' ? (
            <Link to="/admin/media">Volver a Multimedia</Link>
          ) : (
            <Link to="/admin/team">Volver a Equipo</Link>
          ))}
        {error && <p role="alert">{error}</p>}
      </>
    )
  return (
    <>
      <p role="alert">El flujo no está disponible para esta sesión.</p>
      <Link to="/admin/login">Ir a inicio de sesión</Link>
    </>
  )
}
