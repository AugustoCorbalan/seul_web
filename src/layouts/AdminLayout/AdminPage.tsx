import { PageHeading } from '../../components/shared/PlaceholderPage'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { useAdminAuth } from '../../features/adminAuth/adminContext'

export function AdminPage({
  title,
  notFound = false,
}: {
  title: string
  notFound?: boolean
}) {
  const auth = useAdminAuth()
  return (
    <>
      <header className="admin-top">
        <div>
          <span className="admin-label">Panel administrativo</span>
          <PageHeading title={title} />
          {!notFound && (
            <p className="page-note">Sección administrativa en preparación.</p>
          )}
        </div>
        {!auth && (
          <span className="admin-demo">
            Modo demostración · Sin autenticación real
          </span>
        )}
      </header>
      {notFound && <ButtonLink to="/admin">Volver al panel</ButtonLink>}
    </>
  )
}
