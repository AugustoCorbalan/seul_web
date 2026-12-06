import { Link } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { essentialPack, formatArs } from '../catalog/collection'
import { lineKey } from './cart'
import { deliveryPrice } from './cartDelivery'
import { useCart } from './useCart'

export function CartEmpty({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="cart-empty">
      <p>Tu carrito está vacío.</p>
      <ButtonLink to="/shop" onClick={onNavigate}>
        Ver colección →
      </ButtonLink>
    </div>
  )
}

export function CartNotices() {
  const { state, lines, loading, catalogError, retryCatalog } = useCart()
  return (
    <>
      {state.storageNotice && (
        <p className="cart-note" role="status">
          {state.storageNotice}
        </p>
      )}
      {state.lines.length > 0 && loading && (
        <p role="status">Cargando carrito…</p>
      )}
      {state.lines.length > 0 && catalogError && (
        <p role="alert">
          No pudimos consultar el catálogo.{' '}
          <button
            className="cart-text-button"
            type="button"
            onClick={retryCatalog}
          >
            Reintentar
          </button>
        </p>
      )}
      {!loading && !catalogError && lines.some(({ issue }) => issue) && (
        <p className="cart-note" role="status">
          Ajustá o quitá las prendas indicadas para continuar.
        </p>
      )}
      {state.feedback?.source === 'cart' && (
        <p className="cart-error" role="alert">
          {state.feedback.message}
        </p>
      )}
    </>
  )
}

export function CartPromotion({ showOffer = false }: { showOffer?: boolean }) {
  const { totals } = useCart()
  const pack = totals.promotions.find(({ id }) => id === essentialPack.id)
  const progress = (pack?.units ?? 0) % essentialPack.quantity
  const applied = pack && pack.discount > 0
  const needed = essentialPack.quantity - progress
  return (
    <div className="cart-promotion">
      <p className="collection-eyebrow">PACK X{essentialPack.quantity}</p>
      <p role="status">
        {applied ? `Pack aplicado · Ahorrás ${formatArs(pack.discount)}.` : ''}
        {(!applied || progress > 0) &&
          ` Agregá ${needed} ${needed === 1 ? 'remera' : 'remeras'} para ${applied ? 'otro pack' : 'activar el pack'}.`}
      </p>
      <progress
        aria-label="Progreso del pack"
        max={essentialPack.quantity}
        value={applied && !progress ? essentialPack.quantity : progress}
      />
      {showOffer && (
        <Link to="/pack" className="cart-promotion-link">
          Ver promoción <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
  )
}

export function CartItems({
  onNavigate,
  showSubtotal = false,
}: {
  onNavigate?: () => void
  showSubtotal?: boolean
}) {
  const { lines, change, remove } = useCart()
  return (
    <ul className="cart-items" aria-label="Prendas seleccionadas" tabIndex={-1}>
      {lines.map(({ selection, product, variant, issue, available }) => {
        const { quantity } = selection
        const name = product?.name ?? 'Prenda ya no disponible'
        const description = variant
          ? `${variant.color.name} · Talle ${variant.size}`
          : 'Variante sin referencia vigente'
        const label = `${name}, ${description}`
        return (
          <li key={lineKey(selection)} className="cart-item">
            {variant && (
              <img
                {...variant.color.image}
                alt={`${name} ${variant.color.name}`}
              />
            )}
            <div className="cart-item-info">
              {product && variant ? (
                <Link
                  className="cart-item-name"
                  to={`/product/${product.slug}?color=${variant.color.slug}`}
                  onClick={onNavigate}
                >
                  {name}
                </Link>
              ) : (
                <strong className="cart-item-name">{name}</strong>
              )}
              <p>{description}</p>
              {showSubtotal && product && variant && (
                <p className="cart-unit-price">
                  {formatArs(product.priceMinor)} por unidad
                </p>
              )}
              {issue && <p className="cart-error">{issue}</p>}
            </div>
            <div className="cart-item-actions">
              <div
                className="cart-quantity"
                role="group"
                aria-label={`Cantidad de ${label}`}
              >
                <button
                  type="button"
                  disabled={quantity <= 1 || available === 0}
                  aria-label={`Reducir cantidad de ${label}`}
                  onClick={() =>
                    change(selection, Math.min(quantity - 1, available))
                  }
                >
                  −
                </button>
                <output aria-label={`Unidades de ${label}`}>{quantity}</output>
                <button
                  type="button"
                  disabled={!!issue}
                  aria-label={`Aumentar cantidad de ${label}`}
                  onClick={() => change(selection, quantity + 1)}
                >
                  +
                </button>
              </div>
              <button
                className="cart-text-button"
                type="button"
                aria-label={`Quitar ${label}`}
                onClick={(event) => {
                  if (document.activeElement === event.currentTarget) {
                    const focusTarget =
                      lines.length > 1
                        ? event.currentTarget.closest('ul')
                        : (event.currentTarget
                            .closest('dialog')
                            ?.querySelector('header button') ??
                          document.getElementById('contenido'))
                    if (focusTarget instanceof HTMLElement) focusTarget.focus()
                  }
                  remove(selection)
                }}
              >
                Quitar
              </button>
            </div>
            {product && variant && (
              <div className="cart-item-price">
                {showSubtotal ? (
                  <span aria-label="Subtotal de la línea">
                    {formatArs(product.priceMinor * quantity)}
                  </span>
                ) : (
                  <>
                    <span>{formatArs(product.priceMinor)} c/u</span>
                    {quantity > 1 && (
                      <span className="cart-line-subtotal">
                        Subtotal {formatArs(product.priceMinor * quantity)}
                      </span>
                    )}
                  </>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function CartAmounts({
  section,
}: {
  section?: 'subtotal' | 'delivery' | 'checkout'
}) {
  return (
    <dl className="cart-amounts">
      {section !== 'delivery' && <CartSubtotal />}
      {section !== 'subtotal' && (
        <CartTotal
          withDelivery={section === 'delivery' || section === 'checkout'}
          labelEstimate={section === 'checkout'}
        />
      )}
    </dl>
  )
}

function CartSubtotal() {
  const { totals } = useCart()
  return (
    <>
      <div>
        <dt>Subtotal</dt>
        <dd>{formatArs(totals.subtotal)}</dd>
      </div>
      {totals.discount > 0 && (
        <div>
          <dt>Descuento pack x{essentialPack.quantity}</dt>
          <dd>−{formatArs(totals.discount)}</dd>
        </div>
      )}
    </>
  )
}

function CartTotal({
  withDelivery,
  labelEstimate,
}: {
  withDelivery: boolean
  labelEstimate: boolean
}) {
  const { totals, state } = useCart()
  const delivery = deliveryPrice(state.delivery)
  return (
    <>
      {withDelivery && (
        <div>
          <dt>
            {state.delivery.method === 'pickup'
              ? 'Retiro'
              : labelEstimate && state.delivery.quote?.simulated
                ? 'Envío estimado'
                : 'Envío'}
          </dt>
          <dd>
            {delivery === undefined
              ? 'A calcular'
              : delivery === 0
                ? 'Sin costo'
                : formatArs(delivery)}
          </dd>
        </div>
      )}
      <div className="cart-total">
        <dt>
          {withDelivery && delivery === undefined ? 'Total parcial' : 'Total'}
        </dt>
        <dd>
          {formatArs(totals.total + (withDelivery ? (delivery ?? 0) : 0))}
        </dd>
      </div>
    </>
  )
}
