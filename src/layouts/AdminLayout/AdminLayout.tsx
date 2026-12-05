import { Link, NavLink, Outlet } from 'react-router'
import { adminNavigation } from '../../app/config/navigation'
import { BrandLogo } from '../../components/layout/BrandLogo'
import { SkipLink } from '../../components/layout/SkipLink'
import { Icon } from '../../components/ui/Icon'
import './AdminLayout.scss'

export function AdminLayout() {
  return (
    <div className="admin-layout">
      <meta name="robots" content="noindex, nofollow" />
      <SkipLink />
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <Link to="/admin" aria-label="SEÚL, inicio del panel">
            <BrandLogo />
          </Link>
          <span>Administración</span>
        </div>
        <nav aria-label="Administración">
          {adminNavigation.map(({ to, label }) => (
            <NavLink key={to} to={to} end>
              {to === '/admin' && <Icon name="dashboard" />}
              {label}
            </NavLink>
          ))}
          <Link className="admin-return" to="/">
            <span aria-hidden="true">←</span> Volver a la tienda
          </Link>
        </nav>
      </aside>
      <main id="contenido" className="admin-main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
