import { Link } from 'react-router'
import { footerNavigation } from '../../app/config/navigation'
import { BrandLogo } from '../../components/layout/BrandLogo'

export function StoreFooter() {
  return (
    <footer className="store-footer">
      <div className="store-footer-brand">
        <Link to="/" aria-label="SEÚL, inicio">
          <BrandLogo />
        </Link>
      </div>
      {footerNavigation.map(({ title, links }) => (
        <nav key={title} aria-label={title}>
          <h2>{title}</h2>
          <ul>
            {links.map(({ to, label }) => (
              <li key={to}>
                <Link to={to}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      ))}
      <div>
        <h2>Seguinos</h2>
        <span>Instagram</span>
      </div>
    </footer>
  )
}
