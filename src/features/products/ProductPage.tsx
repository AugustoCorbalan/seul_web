import { Link, useParams, useSearchParams } from 'react-router'
import {
  NotFoundPage,
  PageHeading,
} from '../../components/shared/PlaceholderPage'
import { toCatalogEntries } from '../catalog/catalog'
import type {
  CatalogEntry,
  CatalogPhoto,
  CatalogProduct,
} from '../catalog/catalog'
import { formatArs } from '../catalog/collection'
import { ProductGrid } from '../catalog/ProductGrid'
import { useCatalogProduct } from '../catalog/useCatalog'
import { ProductGallery } from './ProductGallery'
import { ProductPurchase } from './ProductPurchase'
import './ProductPage.scss'

export function ProductPage() {
  const { slug } = useParams()
  const product = useCatalogProduct(slug)

  if (product.isPending)
    return (
      <div className="product-detail">
        <p role="status">Cargando el producto…</p>
      </div>
    )
  if (product.isError)
    return (
      <div className="product-detail">
        <p role="alert">
          El producto no se pudo cargar.{' '}
          <button type="button" onClick={() => void product.refetch()}>
            Reintentar
          </button>
        </p>
      </div>
    )
  if (!product.data)
    return (
      <div className="product-detail">
        <NotFoundPage />
      </div>
    )

  return <ProductDetail product={product.data} />
}

function ProductDetail({ product }: { product: CatalogProduct }) {
  const [params, setParams] = useSearchParams()
  const entries = toCatalogEntries([product])
  const selected =
    entries.find(({ color }) => color.slug === params.get('color')) ??
    entries[0]
  if (!selected)
    return (
      <div className="product-detail">
        <PageHeading title={product.name} />
        <p role="status">Este producto no tiene variantes disponibles.</p>
      </div>
    )

  const { color } = selected
  const photos: readonly CatalogPhoto[] = [
    {
      ...color.image,
      alt: `${product.name} ${color.name}`,
      label: 'Vista de la prenda',
      caption: 'Imagen editorial del color seleccionado.',
    },
    ...(color.photos ?? []),
    ...(product.referencePhotos ?? []),
  ]
  const otherColors = entries.filter((entry) => entry.color.slug !== color.slug)

  function selectColor(entry: CatalogEntry) {
    const next = new URLSearchParams(params)
    next.set('color', entry.color.slug)
    setParams(next, { preventScrollReset: true })
  }

  return (
    <div className="product-detail">
      <nav className="product-detail-crumb" aria-label="Migas de pan">
        <Link to="/">Inicio</Link> / <Link to="/shop">Tienda</Link> /{' '}
        <span aria-current="page">
          {product.name} · {color.name}
        </span>
      </nav>
      <div className="product-detail-layout">
        <ProductGallery key={`${product.id}:${color.slug}`} photos={photos} />
        <div className="product-detail-info">
          {product.collectionLabel && (
            <p className="collection-eyebrow">{product.collectionLabel}</p>
          )}
          <PageHeading title={product.name} />
          <p className="product-detail-price">
            {formatArs(product.priceMinor)}
          </p>
          <p className="product-detail-description">{product.description}</p>
          <fieldset className="product-detail-field">
            <legend>Color: {color.name}</legend>
            <div className="product-detail-options">
              {entries.map((entry) => (
                <button
                  key={entry.color.slug}
                  type="button"
                  className="product-detail-swatch"
                  style={{ backgroundColor: entry.color.hex }}
                  aria-label={entry.color.name}
                  title={entry.color.name}
                  aria-pressed={color.slug === entry.color.slug}
                  onClick={() => selectColor(entry)}
                />
              ))}
            </div>
          </fieldset>
          <ProductPurchase
            key={`${product.id}:${color.slug}`}
            entry={selected}
          />
          {product.pack && <PackOffer pack={product.pack} />}
          {product.details && (
            <details open>
              <summary>Detalles de la prenda</summary>
              <p>{product.details}</p>
            </details>
          )}
          <details>
            <summary>Envíos y retiro</summary>
            <p>
              Envíos a todo el país mediante Correo Argentino. El costo de envío
              se calcula durante el checkout. Retiro gratuito en Gimnasio Titán,
              Prudencio Bustos 257, Alta Gracia, Córdoba.
            </p>
            <p>
              <Link className="product-detail-text-link" to="/policies/envios">
                Envíos y retiros
              </Link>
            </p>
          </details>
          <p className="product-detail-notice">
            Disponibilidad de talles simulada para esta ficha.
          </p>
        </div>
      </div>
      {otherColors.length > 0 && (
        <section
          className="product-detail-related"
          aria-labelledby="product-related-title"
        >
          <h2 id="product-related-title">Explorá otros colores</h2>
          <ProductGrid entries={otherColors} />
        </section>
      )}
    </div>
  )
}

function PackOffer({ pack }: { pack: NonNullable<CatalogProduct['pack']> }) {
  const savings = pack.individualPriceMinor * pack.quantity - pack.priceMinor
  return (
    <aside
      className="product-detail-offer"
      aria-label={`Pack x${pack.quantity}`}
    >
      <div>
        <p className="collection-eyebrow">Pack x{pack.quantity}</p>
        <p>
          <strong>
            {pack.quantity} remeras por {formatArs(pack.priceMinor)}
          </strong>
          <br />
          Combiná colores y talles. Ahorrás {formatArs(savings)} (
          {formatArs(pack.priceMinor / pack.quantity)} c/u).
        </p>
      </div>
      <Link className="product-detail-text-link" to="/pack">
        Armar pack <span aria-hidden="true">→</span>
      </Link>
    </aside>
  )
}
