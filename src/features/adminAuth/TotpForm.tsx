import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { AdminStore } from './adminContext'
import { useAdminForm } from './adminFormState'

export function TotpForm({
  store,
  allowSetup = false,
}: {
  store: AdminStore
  allowSetup?: boolean
}) {
  const [factors, setFactors] =
    useState<Awaited<ReturnType<AdminStore['factors']>>>()
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [material, setMaterial] =
    useState<Awaited<ReturnType<AdminStore['enrollFactor']>>>()
  const { run, error, pending, alive } = useAdminForm()
  useEffect(() => {
    const controller = new AbortController()
    void store
      .factors(controller.signal)
      .then(setFactors)
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true)
      })
    return () => controller.abort()
  }, [store, attempt])

  function prepare() {
    void run(async () => {
      const factor = await store.enrollFactor(factors?.pending[0])
      if (alive.current) setMaterial(factor)
    }, 'No se pudo preparar el autenticador.')
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const factorId = material?.id ?? String(data.get('factorId'))
    const code = String(data.get('code')).trim()
    if (!/^\d{6}$/.test(code)) return
    void run(async () => {
      await store.verifyFactor(factorId, code)
      if (alive.current) {
        setMaterial(undefined)
        store.recheck()
      }
    }, 'No se pudo verificar el código. Usá el código vigente del autenticador.')
  }

  if (loadError)
    return (
      <>
        <p role="alert">No se pudieron consultar los autenticadores.</p>
        <button
          type="button"
          onClick={() => {
            setLoadError(false)
            setAttempt(attempt + 1)
          }}
        >
          Reintentar
        </button>
      </>
    )
  if (!factors) return <p role="status">Consultando autenticadores…</p>
  return (
    <div className="admin-auth-form">
      {material ? (
        <>
          <img
            src={material.qr}
            alt="Código QR para configurar TOTP"
            width={180}
            height={180}
          />
          <details>
            <summary>Configurar manualmente</summary>
            <p>
              <code>{material.secret}</code>
            </p>
          </details>
        </>
      ) : (
        factors.verified.length === 0 &&
        (allowSetup ? (
          <button type="button" onClick={prepare} disabled={pending}>
            {factors.pending.length
              ? 'Reemplazar configuración pendiente'
              : 'Generar código QR'}
          </button>
        ) : (
          <Link to="/admin/mfa/setup">Configurar autenticador</Link>
        ))
      )}
      {(material || factors.verified.length > 0) && (
        <form className="admin-auth-form" onSubmit={verify}>
          {!material && (
            <label>
              Autenticador
              <select name="factorId">
                {factors.verified.map((id, index) => (
                  <option key={id} value={id}>
                    Autenticador {index + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Código de seis dígitos
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </label>
          <button type="submit" disabled={pending}>
            {pending ? 'Verificando…' : 'Verificar código'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
