import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  memberRole,
  type TeamAction,
} from '../../services/supabase/adminOperations'
import { useAdminAuth } from './adminContext'
import { useAdminForm } from './adminFormState'
import { AdminPage } from '../../layouts/AdminLayout/AdminPage'

export function AdminTeam() {
  const auth = useAdminAuth()
  if (auth?.state.kind !== 'authorized') return <AdminPage title="Equipo" />
  return (
    <TeamControls
      store={auth.store}
      memberId={auth.state.membership.id}
      canManage={auth.state.membership.permissions.includes('members:manage')}
    />
  )
}

function TeamControls({
  store,
  memberId,
  canManage,
}: {
  store: NonNullable<ReturnType<typeof useAdminAuth>>['store']
  memberId: string
  canManage: boolean
}) {
  const [page, setPage] = useState(1)
  const [recovery, setRecovery] = useState<string>()
  const [message, setMessage] = useState('')
  const lastRequest = useRef<
    { intention: string; requestId: string } | undefined
  >(undefined)
  const { run, pending, error, alive } = useAdminForm()
  const members = useQuery({
    queryKey: ['admin', 'members', page],
    queryFn: ({ signal }) => store.members(page, signal),
  })

  function requestId(intention: string) {
    if (lastRequest.current?.intention !== intention)
      lastRequest.current = { intention, requestId: crypto.randomUUID() }
    return lastRequest.current.requestId
  }
  function execute(action: TeamAction) {
    void run(async () => {
      setMessage('')
      await store.mutate(action)
      if (!alive.current) return
      lastRequest.current = undefined
      setMessage(
        action.action === 'start_recovery'
          ? `Recuperación autorizada. Referencia para compartir con el integrante verificado: ${action.requestId}`
          : 'Operación confirmada.',
      )
      setRecovery(undefined)
      void members.refetch()
    }, 'No se pudo completar la operación administrativa.')
  }
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const role = memberRole.parse(data.get('role'))
    const email = String(data.get('email')).trim().toLowerCase()
    execute({
      action: 'invite',
      requestId: requestId(JSON.stringify(['invite', email, role])),
      email,
      role,
    })
  }

  return (
    <>
      <h1>Equipo</h1>
      {canManage && (
        <>
          <p>
            Para operaciones sensibles, verificá tu autenticador y volvé a
            enviar la operación.
          </p>
          <Link to="/admin/mfa/verify">
            Verificar TOTP para operaciones sensibles
          </Link>
          <form className="admin-auth-form" onSubmit={invite}>
            <label>
              Correo de la invitación
              <input name="email" type="email" maxLength={254} required />
            </label>
            <label>
              Rol
              <select name="role" defaultValue="operator">
                <option value="operator">Operador</option>
                <option value="admin">Administrador</option>
                <option value="owner">Owner</option>
              </select>
            </label>
            <button type="submit" disabled={pending}>
              Enviar invitación
            </button>
          </form>
        </>
      )}
      {members.isPending && <p role="status">Cargando integrantes…</p>}
      {members.isError && (
        <p role="alert">
          No se pudieron consultar los integrantes.{' '}
          <button type="button" onClick={() => void members.refetch()}>
            Reintentar
          </button>
        </p>
      )}
      {members.data?.items.length === 0 && (
        <p>No hay integrantes en esta página.</p>
      )}
      <ul>
        {members.data?.items.map((member) => (
          <li key={member.id}>
            <p>
              {member.invitationEmail ?? 'Integrante'} · {member.role} ·{' '}
              {member.status}
            </p>
            {canManage && member.status === 'invited' && (
              <>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    execute({ action: 'resend', targetId: member.id })
                  }
                >
                  Reenviar invitación
                </button>{' '}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    execute({
                      action: 'cancel_invitation',
                      targetId: member.id,
                      requestId: requestId('cancel:' + member.id),
                    })
                  }
                >
                  Cancelar invitación
                </button>
              </>
            )}
            {canManage &&
              member.status === 'active' &&
              member.id !== memberId && (
                <>
                  {recovery !== member.id ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => setRecovery(member.id)}
                    >
                      Preparar recuperación de MFA
                    </button>
                  ) : (
                    <form
                      className="admin-auth-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        execute({
                          action: 'start_recovery',
                          targetId: member.id,
                          requestId: requestId('recover:' + member.id),
                        })
                      }}
                    >
                      <label>
                        <input type="checkbox" required /> Confirmo que
                        verifiqué la identidad fuera de la interfaz según el
                        procedimiento autorizado.
                      </label>
                      <button type="submit" disabled={pending}>
                        Autorizar recuperación de MFA
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecovery(undefined)}
                      >
                        Cerrar confirmación
                      </button>
                    </form>
                  )}
                </>
              )}
          </li>
        ))}
      </ul>
      {page > 1 && (
        <button
          type="button"
          disabled={pending}
          onClick={() => setPage(page - 1)}
        >
          Página anterior
        </button>
      )}
      {page < 1000 && members.data?.items.length === 20 && (
        <button
          type="button"
          disabled={pending}
          onClick={() => setPage(page + 1)}
        >
          Página siguiente
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
