import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useAdminAuth } from './adminContext'
import { useAdminForm } from './adminFormState'
import { PublicImage } from '../catalog/publicMedia'
import {
  mediaItem,
  mediaPage,
  mediaResult,
  syntheticIntent,
} from '../../services/supabase/adminMedia'

type FileAttempt = {
  file: File
  requestId: string
  intentId?: string
  message: string
}

export function AdminMedia() {
  const auth = useAdminAuth()
  return auth?.state.kind === 'authorized' ? (
    <MediaPanel store={auth.store} role={auth.state.membership.role} />
  ) : (
    <p>Multimedia disponible en el panel local autorizado.</p>
  )
}

function MediaPanel({
  store,
  role,
}: {
  store: NonNullable<ReturnType<typeof useAdminAuth>>['store']
  role: 'owner' | 'admin' | 'operator'
}) {
  const [page, setPage] = useState(1)
  const [statusId, setStatusId] = useState<string>()
  const [results, setResults] = useState<FileAttempt[]>([])
  const attempts = useRef<FileAttempt[]>([])
  const { run, error, pending, alive } = useAdminForm()
  const list = useQuery({
    queryKey: ['admin', 'media', page],
    queryFn: async ({ signal }) => {
      const result = mediaPage.parse(
        await store.media({ action: 'list_media', page, pageSize: 20 }, signal),
      )
      if (
        result.page !== page ||
        result.pageSize !== 20 ||
        result.items.length > 20
      )
        throw new Error('Página multimedia inválida')
      return result
    },
  })
  const status = useQuery({
    queryKey: ['admin', 'media-status', statusId],
    enabled: !!statusId,
    queryFn: async ({ signal }) => {
      const result = mediaItem.parse(
        await store.media(
          { action: 'media_status', intentId: statusId! },
          signal,
        ),
      )
      if (result.id !== statusId)
        throw new Error('Identidad multimedia inválida')
      return result
    },
  })

  function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      for (const attempt of attempts.current) {
        if (!alive.current) break
        try {
          if (
            !['image/jpeg', 'image/png', 'image/webp'].includes(
              attempt.file.type,
            ) ||
            attempt.file.size > 10_000_000 ||
            !attempt.file.size
          )
            throw new Error('Archivo fuera de los límites')
          const bitmap = await createImageBitmap(attempt.file)
          const pixels = bitmap.width * bitmap.height
          bitmap.close()
          if (!pixels || pixels > 25_000_000 || !alive.current)
            throw new Error('Dimensiones inválidas')
          attempt.intentId ??= syntheticIntent.parse(
            await store.media({
              action: 'authorize_media_upload',
              requestId: attempt.requestId,
            }),
          ).intentId
          store.rememberSynthetic(attempt.intentId)
          const result = mediaResult.parse(
            await store.media({
              action: 'confirm_media_upload',
              intentId: attempt.intentId,
            }),
          )
          if (result.intentId !== attempt.intentId)
            throw new Error('Identidad multimedia inválida')
          attempt.message = result.state
        } catch (cause) {
          if (cause instanceof DOMException && cause.name === 'AbortError')
            throw cause
          attempt.message = 'No se pudo completar la simulación.'
        }
        if (alive.current)
          setResults(attempts.current.map((item) => ({ ...item })))
      }
      if (alive.current) void list.refetch()
    }, 'La prueba sintética no está disponible.')
  }
  function mutate(action: 'publish_media' | 'delete_media', intentId: string) {
    void run(async () => {
      if (!store.isSynthetic(intentId))
        throw new Error('El intento sintético no pertenece a esta sesión')
      const result = mediaResult.parse(await store.media({ action, intentId }))
      if (result.intentId !== intentId)
        throw new Error('Identidad multimedia inválida')
      const attempt = attempts.current.find(
        (item) => item.intentId === intentId,
      )
      if (attempt) attempt.message = result.state
      if (alive.current) {
        setResults(attempts.current.map((item) => ({ ...item })))
        void list.refetch()
        if (statusId) void status.refetch()
      }
    }, 'No se pudo completar la operación multimedia.')
  }

  return (
    <>
      <h1>Multimedia</h1>
      {role !== 'operator' && (
        <form className="admin-auth-form" onSubmit={simulate}>
          <p>
            Circuito sintético local. Valida la selección y prueba Edge sin
            enviar los archivos a ningún proveedor.
          </p>
          <label>
            Archivos JPEG, PNG o WebP
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              required
              disabled={pending}
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? [])
                event.currentTarget.setCustomValidity(
                  files.length > 5
                    ? 'Seleccioná hasta cinco archivos por prueba.'
                    : '',
                )
                attempts.current = files.slice(0, 5).map((file) => ({
                  file,
                  requestId: crypto.randomUUID(),
                  message: 'Pendiente',
                }))
                setResults([...attempts.current])
              }}
            />
          </label>
          <label>
            <input type="checkbox" required disabled={pending} /> Usar
            únicamente el circuito sintético
          </label>
          <button type="submit" disabled={pending}>
            Validar y simular carga
          </button>
        </form>
      )}
      {results.length > 0 && (
        <ul>
          {results.map(({ file, requestId, intentId, message }) => (
            <li key={requestId}>
              {file.name} · {message}{' '}
              {intentId && message === 'verified' && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => mutate('publish_media', intentId)}
                >
                  Simular publicación
                </button>
              )}{' '}
              {role === 'owner' &&
                intentId &&
                ['verified', 'published', 'delete_pending'].includes(
                  message,
                ) && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => mutate('delete_media', intentId)}
                  >
                    Simular borrado
                  </button>
                )}
            </li>
          ))}
        </ul>
      )}
      {role === 'owner' && (
        <Link to="/admin/mfa/verify" state={{ returnTo: '/admin/media' }}>
          Verificar TOTP para borrado
        </Link>
      )}
      {error && <p role="alert">{error}</p>}
      {list.isPending && <p role="status">Cargando multimedia…</p>}
      {list.isError && (
        <p role="alert">
          No se pudo consultar multimedia.{' '}
          <button type="button" onClick={() => void list.refetch()}>
            Reintentar
          </button>
        </p>
      )}
      {list.data?.items.length === 0 && <p>No hay recursos multimedia.</p>}
      <ul>
        {list.data?.items.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => setStatusId(item.id)}>
              Consultar {item.id}
            </button>{' '}
            · {item.state}{' '}
            {store.isSynthetic(item.id) &&
              role !== 'operator' &&
              item.state === 'verified' && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => mutate('publish_media', item.id)}
                >
                  Simular publicación
                </button>
              )}{' '}
            {store.isSynthetic(item.id) &&
              role === 'owner' &&
              ['verified', 'published', 'delete_pending'].includes(
                item.state,
              ) && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => mutate('delete_media', item.id)}
                >
                  Simular borrado
                </button>
              )}
          </li>
        ))}
      </ul>
      {page > 1 && (
        <button type="button" onClick={() => setPage(page - 1)}>
          Anterior
        </button>
      )}{' '}
      {page < 1000 &&
        list.data &&
        page * list.data.pageSize < list.data.total && (
          <button type="button" onClick={() => setPage(page + 1)}>
            Siguiente
          </button>
        )}
      {statusId && status.isPending && (
        <p role="status">Consultando recurso…</p>
      )}
      {status.isError && <p role="alert">No se pudo consultar el recurso.</p>}
      {status.data && (
        <section aria-label="Estado del recurso">
          <p>{status.data.state}</p>
          {status.data.delivery && (
            <PublicImage
              media={status.data.delivery}
              alt="Copia comercial"
              sizes="320px"
            />
          )}
        </section>
      )}
    </>
  )
}
