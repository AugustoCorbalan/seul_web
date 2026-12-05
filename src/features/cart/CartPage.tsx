import { useState } from 'react'
import { Link } from 'react-router'
import { PageHeading } from '../../components/shared/PlaceholderPage'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { formatArs } from '../catalog/collection'
import {
  CartAmounts,
  CartEmpty,
  CartItems,
  CartNotices,
  CartPromotion,
} from './CartContents'
import { cartLogistics } from './cartDelivery'
import { useCart } from './useCart'

export function CartPage() {
  const { state, totals, loading, catalogError, canCheckout, empty } = useCart()
  return (
    <div className="cart-page">
      <nav className="cart-crumb" aria-label="Migas de pan">
        <Link to="/">Inicio</Link> / <span aria-current="page">Carrito</span>
      </nav>
      <div className="cart-page-intro">
        <p className="collection-eyebrow">Tu selección</p>
        <PageHeading title="Tu carrito" />
        <p className="cart-note" role="status">
          {totals.units} {totals.units === 1 ? 'prenda' : 'prendas'}
        </p>
      </div>
      <CartNotices />
      {!state.lines.length ? (
        <CartEmpty />
      ) : (
        <div className="cart-layout">
          <section aria-label="Detalle del carrito">
            {!loading && !catalogError && (
              <>
                <CartPromotion showOffer />
                <div className="cart-list-head" aria-hidden="true">
                  <span>Producto</span>
                  <span>Cantidad</span>
                  <span>Subtotal</span>
                </div>
                <CartItems showSubtotal />
              </>
            )}
            <div className="cart-page-actions">
              <Link className="cart-text-button" to="/shop">
                ← Seguir comprando
              </Link>
              <button
                className="cart-text-button"
                type="button"
                onClick={() => {
                  document.getElementById('contenido')?.focus()
                  empty()
                }}
              >
                Vaciar carrito
              </button>
            </div>
          </section>
          <aside className="cart-summary" aria-labelledby="cart-summary-title">
            <h2 id="cart-summary-title">Resumen de compra</h2>
            {!loading && !catalogError && <CartAmounts section="subtotal" />}
            <div className="cart-summary-section">
              <CartDelivery />
            </div>
            <div className="cart-summary-section">
              <CartCoupon />
            </div>
            <div className="cart-summary-checkout">
              {!loading && !catalogError && <CartAmounts section="delivery" />}
              {canCheckout ? (
                <ButtonLink className="collection-cta" to="/checkout">
                  Iniciar compra <span aria-hidden="true">→</span>
                </ButtonLink>
              ) : (
                <>
                  <button
                    type="button"
                    className="button-link collection-cta"
                    disabled
                    aria-describedby="cart-checkout-hint"
                  >
                    Iniciar compra <span aria-hidden="true">→</span>
                  </button>
                  <p id="cart-checkout-hint" className="cart-note">
                    Revisá las prendas y elegí la entrega para continuar.
                  </p>
                </>
              )}
              <p className="cart-note">
                Pago a través de Mercado Pago en el checkout definitivo.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}

function CartDelivery() {
  const { state, setMethod, setPostalCode, quote } = useCart()
  const { delivery, quoteError } = state
  return (
    <section aria-label="Modalidades de entrega">
      <fieldset className="cart-delivery">
        <legend>Modalidad de entrega</legend>
        <label>
          <input
            type="radio"
            name="cart-delivery"
            checked={delivery.method === 'shipping'}
            onChange={() => setMethod('shipping')}
          />{' '}
          Envío a domicilio
        </label>
        <label>
          <input
            type="radio"
            name="cart-delivery"
            checked={delivery.method === 'pickup'}
            onChange={() => setMethod('pickup')}
          />{' '}
          Retiro presencial
        </label>
      </fieldset>
      {delivery.method === 'shipping' ? (
        <form
          className="cart-entry-form"
          onSubmit={(event) => {
            event.preventDefault()
            quote()
          }}
        >
          <p className="cart-note">
            {cartLogistics.carrier} · Envíos a todo el país
          </p>
          <label htmlFor="cart-postal">Código postal</label>
          <div>
            <input
              id="cart-postal"
              type="text"
              autoComplete="shipping postal-code"
              placeholder="Ej. 5186"
              value={delivery.postalCode}
              onChange={(event) => setPostalCode(event.target.value)}
              aria-invalid={!!quoteError}
              aria-describedby={quoteError ? 'cart-postal-error' : undefined}
            />
            <button className="button-link cart-secondary" type="submit">
              Calcular
            </button>
          </div>
          {quoteError && (
            <p id="cart-postal-error" className="cart-error" role="alert">
              {quoteError}
            </p>
          )}
          {delivery.quote && (
            <p className="cart-note" role="status">
              Estimación simulada: {formatArs(delivery.quote.amountMinor)}. No
              es una cotización real de {cartLogistics.carrier}.
            </p>
          )}
        </form>
      ) : (
        <p className="cart-note">
          <strong>Retiro sin costo · {cartLogistics.pickup.venue}</strong>
          <br />
          {cartLogistics.pickup.address}
        </p>
      )}
    </section>
  )
}

function CartCoupon() {
  const [unavailable, setUnavailable] = useState(false)
  return (
    <form
      className="cart-entry-form"
      onSubmit={(event) => {
        event.preventDefault()
        setUnavailable(true)
      }}
    >
      <label htmlFor="cart-coupon">Cupón de descuento</label>
      <div>
        <input
          id="cart-coupon"
          type="text"
          placeholder="Código de cupón"
          onChange={() => setUnavailable(false)}
        />
        <button className="button-link cart-secondary" type="submit">
          Aplicar
        </button>
      </div>
      {unavailable && (
        <p className="cart-note" role="status">
          No hay cupones disponibles.
        </p>
      )}
    </form>
  )
}

export function CheckoutPreview() {
  const { canCheckout } = useCart()
  return (
    <>
      <PageHeading title="Checkout" />
      <p className="page-note">
        {canCheckout
          ? 'El checkout está en preparación.'
          : 'Revisá tu carrito y elegí la entrega para continuar.'}
      </p>
      <ButtonLink to="/cart">Volver al carrito</ButtonLink>
    </>
  )
}
