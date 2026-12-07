import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { PageHeading } from '../../components/shared/PlaceholderPage'
import { productSizes, toCatalogEntries } from '../catalog/catalog'
import type { CatalogEntry, CatalogProduct } from '../catalog/catalog'
import { essentialPack, formatArs } from '../catalog/collection'
import { usePackProducts } from '../catalog/useCatalog'
import { ProductSizeGuide } from '../products/ProductSizeGuide'
import type { PurchaseSelection } from '../products/purchaseSelection'
import { ColorOptions, SizeOptions } from '../products/VariantOptions'
import { availablePackVariant, evaluatePack } from './packSelection'
import type { PackSlot } from './packSelection'
import { useCart } from '../cart/useCart'
import './PackPage.scss'

const { id, quantity, priceMinor, individualPriceMinor, initialColorSlugs } =
  essentialPack
const individualTotal = individualPriceMinor * quantity
const savings = individualTotal - priceMinor

export function PackPage() {
  const cart = useCart()
  const catalog = usePackProducts(id)

  if (catalog.isPending)
    return (
      <div className="pack-builder">
        <p role="status">Cargando el pack…</p>
      </div>
    )
  if (catalog.isError)
    return (
      <div className="pack-builder">
        <p role="alert">
          El pack no se pudo cargar.{' '}
          <button type="button" onClick={() => void catalog.refetch()}>
            Reintentar
          </button>
        </p>
      </div>
    )

  const entries = toCatalogEntries(catalog.data ?? [])
  if (!entries.length)
    return (
      <div className="pack-builder">
        <PageHeading title={`Armá tu pack x${quantity}`} />
        <p role="status">El pack no tiene prendas disponibles.</p>
      </div>
    )

  return (
    <PackConfigurator
      entries={entries}
      onPurchase={(selections) => cart.addMany(selections, 'pack')}
      onEdit={() => cart.dismiss('pack')}
      purchaseError={
        cart.state.feedback?.source === 'pack'
          ? cart.state.feedback.message
          : undefined
      }
    />
  )
}

export function PackConfigurator({
  entries,
  onPurchase,
  onEdit,
  purchaseError,
}: {
  entries: readonly CatalogEntry[]
  onPurchase: (selections: readonly PurchaseSelection[]) => void
  onEdit?: () => void
  purchaseError?: string
}) {
  const products = [
    ...new Map(entries.map(({ product }) => [product.id, product])).values(),
  ]
  const [slots, setSlots] = useState<PackSlot[]>(() =>
    Array.from({ length: quantity }, (_, index) => {
      const option =
        entries.find(({ color }) => color.slug === initialColorSlugs[index]) ??
        entries[index % entries.length]
      return { productId: option.product.id, colorSlug: option.color.slug }
    }),
  )
  const { completed, states, selections } = evaluatePack(
    slots,
    products,
    quantity,
  )
  const chosen = slots.map((slot) =>
    entries.find(
      ({ product, color }) =>
        product.id === slot.productId && color.slug === slot.colorSlug,
    ),
  )
  const hasStockError = states.includes('stock')
  const hasUnavailable = states.includes('unavailable')

  function select(index: number, next: PackSlot) {
    onEdit?.()
    setSlots((previous) =>
      previous.map((slot, position) => (position === index ? next : slot)),
    )
  }

  function changeColor(index: number, entry: CatalogEntry) {
    const previous = slots[index]
    if (
      previous.productId === entry.product.id &&
      previous.colorSlug === entry.color.slug
    )
      return
    const next: PackSlot = {
      productId: entry.product.id,
      colorSlug: entry.color.slug,
      size: previous.size,
    }
    const others = slots.filter((_, position) => index !== position)
    // Existing slots keep priority when retaining a size after a color change.
    const status = evaluatePack(
      [...others, next],
      products,
      quantity,
    ).states.at(-1)
    select(index, status === 'ready' ? next : { ...next, size: undefined })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selections) return
    onPurchase(selections)
  }

  return (
    <div className="pack-builder">
      <nav className="pack-builder-crumb" aria-label="Migas de pan">
        <Link to="/">Inicio</Link> / <Link to="/shop">Tienda</Link> /{' '}
        <span aria-current="page">Pack x{quantity}</span>
      </nav>
      <div className="pack-builder-intro">
        {products[0].collectionLabel && (
          <p className="collection-eyebrow">{products[0].collectionLabel}</p>
        )}
        <PageHeading title={`Armá tu pack x${quantity}`} />
        <p>
          Tres esenciales, una combinación propia. Elegí el color y talle de
          cada remera y ahorrá {formatArs(savings)}.
        </p>
        {products[0].sizeGuide && (
          <ProductSizeGuide
            guide={products[0].sizeGuide}
            trigger="Consultar guía de talles ↗"
            triggerClassName="pack-builder-guide"
          />
        )}
      </div>

      <form className="pack-builder-layout" onSubmit={submit}>
        <div className="pack-builder-cards">
          {slots.map((slot, index) => {
            const current = chosen[index] ?? entries[0]
            const colors = entries.filter(
              ({ product }) => product.id === current.product.id,
            )
            return (
              <PackGarment
                key={index}
                index={index}
                entry={current}
                colors={colors}
                products={products}
                size={chosen[index] ? slot.size : undefined}
                ready={states[index] === 'ready'}
                onColor={(entry) => changeColor(index, entry)}
                onProduct={(productId) => {
                  const option = entries.find(
                    ({ product }) => product.id === productId,
                  )
                  if (option)
                    select(index, { productId, colorSlug: option.color.slug })
                }}
                onSize={(size) =>
                  select(index, {
                    productId: current.product.id,
                    colorSlug: current.color.slug,
                    size,
                  })
                }
              />
            )
          })}
        </div>

        <aside
          className="pack-builder-summary"
          aria-labelledby="pack-summary-title"
        >
          <p className="collection-eyebrow">Tu combinación</p>
          <h2 id="pack-summary-title">Pack x{quantity}</h2>
          <p
            className="pack-builder-note"
            id="pack-progress-status"
            role="status"
          >
            {selections
              ? 'Tu pack está listo'
              : `${completed} de ${quantity} remeras configuradas`}
          </p>
          <div
            className="pack-builder-progress"
            role="progressbar"
            aria-label="Progreso de configuración"
            aria-valuemin={0}
            aria-valuemax={quantity}
            aria-valuenow={completed}
          >
            <div style={{ width: `${(completed / quantity) * 100}%` }} />
          </div>
          <ol className="pack-builder-list">
            {slots.map((slot, index) => (
              <li key={index}>
                {products.length > 1 &&
                  chosen[index] &&
                  `${chosen[index].product.name} · `}
                {chosen[index]?.color.name ?? 'Color no disponible'} ·{' '}
                {slot.size ?? 'Talle pendiente'}
                {states[index] === 'stock' && ' · Sin unidades suficientes'}
                {states[index] === 'unavailable' && ' · Revisá la selección'}
              </li>
            ))}
          </ol>
          {(hasStockError || hasUnavailable) && (
            <p
              id="pack-selection-error"
              className="pack-builder-error"
              role="alert"
            >
              {hasStockError
                ? 'La combinación supera las unidades disponibles de muestra. Elegí otro talle o color en la prenda indicada.'
                : 'Hay una variante no disponible. Revisá el color y el talle de la prenda indicada.'}
            </p>
          )}
          <dl className="pack-builder-prices">
            <div>
              <dt>Precio individual x{quantity}</dt>
              <dd>
                <del>{formatArs(individualTotal)}</del>
              </dd>
            </div>
            <div>
              <dt>Ahorro del pack</dt>
              <dd>
                <strong>−{formatArs(savings)}</strong>
              </dd>
            </div>
            <div className="pack-builder-total">
              <dt>Total</dt>
              <dd>{formatArs(priceMinor)}</dd>
            </div>
          </dl>
          <p className="pack-builder-note">
            {formatArs(priceMinor / quantity)} por remera · Envío no incluido.
          </p>
          <button
            type="submit"
            className="button-link collection-cta pack-builder-submit"
            disabled={!selections}
            aria-describedby={
              hasStockError || hasUnavailable
                ? 'pack-progress-status pack-selection-error'
                : 'pack-progress-status'
            }
          >
            <span>Agregar pack al carrito</span>
            <span aria-hidden="true">→</span>
          </button>
          <p className="pack-builder-note">
            Podés repetir colores y talles. La disponibilidad es simulada.
          </p>
          {purchaseError && (
            <p className="pack-builder-error" role="alert">
              {purchaseError}
            </p>
          )}
        </aside>
      </form>
    </div>
  )
}

function PackGarment({
  index,
  entry,
  colors,
  products,
  size,
  ready,
  onColor,
  onProduct,
  onSize,
}: {
  index: number
  entry: CatalogEntry
  colors: readonly CatalogEntry[]
  products: readonly CatalogProduct[]
  size?: string
  ready: boolean
  onColor: (entry: CatalogEntry) => void
  onProduct: (productId: string) => void
  onSize: (size: string) => void
}) {
  const { product, color } = entry
  const heading = `pack-garment-${index}`
  return (
    <article className="pack-builder-card" aria-labelledby={heading}>
      <header>
        <h2 id={heading}>Remera {String(index + 1).padStart(2, '0')}</h2>
        {ready && <span>✓ Lista</span>}
      </header>
      <img {...color.image} alt={`${product.name} ${color.name}`} />
      <div className="pack-builder-fields">
        {products.length > 1 ? (
          <label>
            Modelo{' '}
            <select
              value={product.id}
              onChange={(event) => onProduct(event.target.value)}
            >
              {products.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            <strong>{product.name}</strong>
          </p>
        )}
        <fieldset>
          <legend>Color: {color.name}</legend>
          <ColorOptions
            colors={colors.map((option) => option.color)}
            selected={color.slug}
            onSelect={(slug) => {
              const option = colors.find((entry) => entry.color.slug === slug)
              if (option) onColor(option)
            }}
          />
        </fieldset>
        <fieldset>
          <legend>Talle: {size ?? 'Elegí tu talle'}</legend>
          <SizeOptions
            sizes={productSizes(product)}
            selected={size}
            available={(option) =>
              !!availablePackVariant(product, color.slug, option)
            }
            onSelect={onSize}
          />
        </fieldset>
      </div>
    </article>
  )
}
