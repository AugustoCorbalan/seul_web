import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { Icon } from '../../components/ui/Icon'
import {
  CartAmounts,
  CartEmpty,
  CartItems,
  CartNotices,
  CartPromotion,
} from './CartContents'
import { useCart } from './useCart'
import './Cart.scss'

export function CartDrawer() {
  const { state, totals, closeDrawer, canCheckout, loading, catalogError } =
    useCart()
  const { pathname } = useLocation()
  const drawer = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<{ element: HTMLElement | null; pathname: string }>(null)

  useEffect(() => {
    const dialog = drawer.current
    if (!dialog) return
    if (state.drawerOpen && !dialog.open) {
      opener.current = {
        element:
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null,
        pathname,
      }
      dialog.showModal()
      closeButton.current?.focus()
    } else if (!state.drawerOpen && dialog.open) {
      dialog.close()
      const previous = opener.current
      if (previous?.pathname !== pathname)
        document.getElementById('contenido')?.focus()
      else if (
        previous.element?.isConnected &&
        previous.element !== document.body
      )
        previous.element.focus()
      else document.querySelector<HTMLButtonElement>('.cart-trigger')?.focus()
    }
  }, [state.drawerOpen, pathname])

  return (
    <dialog
      ref={drawer}
      id="cart-drawer"
      className="cart-drawer"
      aria-labelledby="cart-drawer-title"
      onCancel={(event) => {
        event.preventDefault()
        closeDrawer()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeDrawer()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const controls = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'button:enabled, a[href], [tabindex="0"]',
          ),
        ]
        const first = controls[0]
        const last = controls.at(-1)
        if (
          (event.shiftKey && document.activeElement === first) ||
          (!event.shiftKey && document.activeElement === last)
        ) {
          event.preventDefault()
          if (event.shiftKey) last?.focus()
          else first?.focus()
        }
      }}
    >
      <div className="cart-drawer-shell">
        <header>
          <div>
            <p className="collection-eyebrow">SEÚL</p>
            <div className="cart-drawer-heading">
              <h2 id="cart-drawer-title">Tu carrito</h2>
              <span role="status">
                {totals.units} {totals.units === 1 ? 'prenda' : 'prendas'}
              </span>
            </div>
          </div>
          <button
            ref={closeButton}
            className="icon-control cart-drawer-close"
            type="button"
            aria-label="Cerrar carrito"
            onClick={closeDrawer}
          >
            <Icon name="close" />
          </button>
        </header>
        {state.drawerOpen && (
          <div className="cart-drawer-scroll">
            <div
              className="cart-drawer-lines"
              tabIndex={
                state.lines.length && !loading && !catalogError ? 0 : undefined
              }
              role="region"
              aria-label="Contenido del carrito"
            >
              <CartNotices />
              {!state.lines.length ? (
                <CartEmpty onNavigate={closeDrawer} />
              ) : (
                !loading &&
                !catalogError && (
                  <>
                    <CartPromotion />
                    <CartItems onNavigate={closeDrawer} />
                  </>
                )
              )}
            </div>
            {state.lines.length > 0 && !loading && !catalogError && (
              <div className="cart-drawer-summary">
                <CartAmounts />
                <div className="cart-ctas">
                  {canCheckout ? (
                    <>
                      <ButtonLink
                        className="collection-cta"
                        to="/checkout"
                        onClick={closeDrawer}
                      >
                        Iniciar compra <span aria-hidden="true">→</span>
                      </ButtonLink>
                      <ButtonLink
                        to="/cart"
                        className="collection-cta"
                        onClick={closeDrawer}
                      >
                        Ver carrito <span aria-hidden="true">→</span>
                      </ButtonLink>
                    </>
                  ) : (
                    <>
                      <p className="cart-note">
                        Elegí la entrega en el carrito.
                      </p>
                      <ButtonLink
                        className="collection-cta"
                        to="/cart"
                        onClick={closeDrawer}
                      >
                        Ver carrito <span aria-hidden="true">→</span>
                      </ButtonLink>
                      <Link
                        to="/shop"
                        className="cart-text-button"
                        onClick={closeDrawer}
                      >
                        Seguir comprando
                      </Link>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  )
}
