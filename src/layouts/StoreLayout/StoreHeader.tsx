import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { dataConfig } from '../../services/browserData'
import { storeNavigation } from '../../app/config/navigation'
import { BrandLogo } from '../../components/layout/BrandLogo'
import { Icon } from '../../components/ui/Icon'
import { useCart } from '../../features/cart/useCart'
import { StoreSearch } from './StoreSearch'

export function StoreHeader() {
  const { pathname } = useLocation()

  return (
    <header className="store-header">
      <Link className="store-announcement" to="/policies/envios">
        <span>
          <Icon name="truck" />
          Envíos a todo el país
        </span>
      </Link>
      <StoreNavigation key={pathname} />
      <NavLink className="store-mobile-tracking" to="/track">
        <Icon name="parcel" />
        Seguir mi pedido <span aria-hidden="true">→</span>
      </NavLink>
    </header>
  )
}

function StoreNavigation() {
  const navigate = useNavigate()
  const { totals, state, openDrawer } = useCart()
  const [expanded, setExpanded] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)

  function handleEscape(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      setExpanded(false)
      trigger.current?.focus()
    }
  }

  return (
    <div className="store-header-bar" onKeyDown={handleEscape}>
      <button
        ref={trigger}
        className="icon-control store-menu-toggle"
        type="button"
        aria-label={expanded ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={expanded}
        aria-controls="store-mobile-menu"
        onClick={() => setExpanded(!expanded)}
      >
        <Icon name={expanded ? 'close' : 'menu'} />
      </button>
      <nav
        className="store-mobile-menu"
        id="store-mobile-menu"
        aria-label="Menú mobile"
        hidden={!expanded}
      >
        {storeNavigation.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => {
              setExpanded(false)
              trigger.current?.focus()
            }}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Link className="store-brand" to="/" aria-label="SEÚL, inicio">
        <BrandLogo />
      </Link>
      <nav className="store-desktop-nav" aria-label="Navegación principal">
        {storeNavigation.map(({ to, label }) => (
          <NavLink key={to} to={to}>
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="store-header-tools">
        <StoreSearch />
        <button
          type="button"
          className="icon-control cart-trigger"
          aria-label={
            totals.units
              ? `Carrito, ${totals.units} ${totals.units === 1 ? 'prenda' : 'prendas'}`
              : 'Carrito'
          }
          aria-haspopup="dialog"
          aria-expanded={state.drawerOpen}
          aria-controls="cart-drawer"
          onClick={
            dataConfig.mode === 'mock'
              ? openDrawer
              : () => void navigate('/cart')
          }
        >
          <Icon name="cart" />
          {totals.units > 0 && <span aria-hidden="true">{totals.units}</span>}
        </button>
      </div>
    </div>
  )
}
