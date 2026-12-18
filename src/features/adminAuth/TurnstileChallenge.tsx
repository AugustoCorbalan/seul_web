import type { useTurnstile } from './turnstile'

export function TurnstileChallenge({
  enabled,
  status,
  attach,
  retry,
}: Pick<
  ReturnType<typeof useTurnstile>,
  'enabled' | 'status' | 'attach' | 'retry'
>) {
  if (!enabled) return null
  return (
    <div aria-label="Verificación de seguridad">
      <div ref={attach} />
      {status === 'loading' && <p role="status">Cargando la verificación…</p>}
      {status === 'ready' && <p role="status">Verificación lista.</p>}
      {(status === 'expired' || status === 'unavailable') && (
        <>
          <p role="alert">
            {status === 'expired'
              ? 'La verificación venció.'
              : 'No se pudo cargar la verificación.'}
          </p>
          <button type="button" onClick={retry}>
            Reiniciar verificación
          </button>
        </>
      )}
    </div>
  )
}
