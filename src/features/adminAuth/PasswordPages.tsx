import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { dataConfig } from '../../services/browserData'
import { createPasswordRecovery } from '../../services/supabase/passwordRecovery'
import { currentInvitation, parseRecovery } from './adminCallbacks'
import { useAdminForm } from './adminFormState'
import { TurnstileChallenge } from './TurnstileChallenge'
import { useTurnstile } from './turnstile'

async function openRecovery() {
  if (dataConfig.mode !== 'supabase')
    throw new Error('Recuperación local no disponible.')
  return createPasswordRecovery(dataConfig)
}

export function RequestPassword({
  invitation = false,
}: {
  invitation?: boolean
}) {
  const { run, error, pending, alive } = useAdminForm()
  const [sent, setSent] = useState(false)
  const challenge = useTurnstile(
    dataConfig.mode === 'supabase' ? dataConfig.turnstileSiteKey : undefined,
  )
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const captchaToken = challenge.take()
    if (captchaToken === null) return
    const email = String(new FormData(event.currentTarget).get('email')).trim()
    void run(async () => {
      let recovery: Awaited<ReturnType<typeof openRecovery>> | undefined
      try {
        recovery = await openRecovery()
        await recovery.request(email, captchaToken)
        if (alive.current) setSent(true)
      } finally {
        if (alive.current && challenge.enabled) challenge.retry()
        await recovery?.dispose()
      }
    }, 'No se pudo procesar la solicitud. Volvé a intentar.')
  }
  return (
    <>
      <h1>{invitation ? 'Configurá tu contraseña' : 'Recuperar contraseña'}</h1>
      {sent ? (
        <p role="status">
          Si la cuenta puede recibir este enlace, te enviamos instrucciones por
          correo. Abrí el enlace en esta pestaña para continuar.
        </p>
      ) : (
        <form className="admin-auth-form" onSubmit={submit}>
          <label>
            Correo electrónico
            <input
              name="email"
              type="email"
              maxLength={254}
              autoComplete="email"
              required
            />
          </label>
          <TurnstileChallenge
            enabled={challenge.enabled}
            status={challenge.status}
            attach={challenge.attach}
            retry={challenge.retry}
          />
          <button
            type="submit"
            disabled={
              pending || (challenge.enabled && challenge.status !== 'ready')
            }
          >
            {pending ? 'Enviando…' : 'Enviar enlace'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <Link
        to={invitation ? '/admin/accept-invitation' : '/admin/login'}
        state={invitation ? { login: true } : undefined}
      >
        Ir a inicio de sesión
      </Link>
    </>
  )
}

export function ResetPassword() {
  const { search, hash, pathname } = useLocation()
  const navigate = useNavigate()
  const source = search + hash
  const [attempt, setAttempt] = useState(() => ({
    source,
    callback: parseRecovery(search, hash),
    revision: 0,
  }))
  useEffect(() => {
    if (!source) return
    if (source === attempt.source) {
      void navigate(pathname, { replace: true })
      return
    }
    const reset = setTimeout(
      () =>
        setAttempt({
          source,
          callback: parseRecovery(search, hash),
          revision: attempt.revision + 1,
        }),
      0,
    )
    return () => clearTimeout(reset)
  }, [source, search, hash, attempt, navigate, pathname])
  if (source && source !== attempt.source)
    return <p role="status">Verificando enlace…</p>
  return <ResetForm key={attempt.revision} callback={attempt.callback} />
}

function ResetForm({
  callback,
}: {
  callback: ReturnType<typeof parseRecovery>
}) {
  const service = useRef<Awaited<ReturnType<typeof openRecovery>> | undefined>(
    undefined,
  )
  const { run, error, pending, alive } = useAdminForm()
  const [finished, setFinished] = useState(false)
  const [mismatch, setMismatch] = useState(false)
  useEffect(
    () => () => {
      void service.current?.dispose()
    },
    [],
  )

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!callback) return
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password'))
    const matches = password === data.get('confirmation')
    setMismatch(!matches)
    if (!matches) return
    void run(async () => {
      const recovery = service.current ?? (await openRecovery())
      if (!alive.current) {
        await recovery.dispose()
        return
      }
      service.current = recovery
      await recovery.update(callback.code, password)
      if (alive.current) setFinished(true)
    }, 'No se pudo guardar la contraseña. El enlace puede haber vencido o ya estar utilizado.')
  }

  if (finished)
    return (
      <>
        <h1>Contraseña actualizada</h1>
        <Link
          to={currentInvitation() ? '/admin/accept-invitation' : '/admin/login'}
          state={{ login: true }}
          replace
        >
          Continuar al inicio de sesión
        </Link>
      </>
    )
  if (!callback)
    return (
      <>
        <h1>Enlace de recuperación inválido</h1>
        <Link to="/admin/forgot-password">Solicitar otro enlace</Link>
      </>
    )
  return (
    <>
      <h1>Elegí una nueva contraseña</h1>
      <form className="admin-auth-form" onSubmit={submit}>
        <label>
          Nueva contraseña
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={6}
            maxLength={72}
            required
          />
        </label>
        <label>
          Confirmar contraseña
          <input
            name="confirmation"
            type="password"
            autoComplete="new-password"
            minLength={6}
            maxLength={72}
            required
          />
        </label>
        <button type="submit" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>
      {mismatch && <p role="alert">Las contraseñas deben coincidir.</p>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
