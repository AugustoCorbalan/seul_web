import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import {
  NotFoundPage,
  PageHeading,
} from '../../components/shared/PlaceholderPage'
import { MediaDialog } from '../../components/ui/MediaDialog'
import type { PublicProduct } from '../../services/catalog/publicCatalog'
import { formatArs } from '../catalog/collection'
import { PublicImage } from '../catalog/publicMedia'
import { productOptions } from '../catalog/publicQueries'
import './ProductPage.scss'
import './ProductSizeGuide.scss'

export function PublicProductPage() {
  const { slug = '' } = useParams()
  const query = useQuery(productOptions(slug))
  return (
    <div className="product-detail">
      {query.isPending ? (
        <p role="status">Cargando el producto…</p>
      ) : query.isError ? (
        <p role="alert">
          El producto no se pudo cargar.{' '}
          <button type="button" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        </p>
      ) : !query.data ? (
        <NotFoundPage />
      ) : (
        <>
          {query.isFetching && <p role="status">Actualizando el producto…</p>}
          <ProductDetail key={slug} product={query.data} />
        </>
      )}
    </div>
  )
}

function ProductDetail({ product }: { product: PublicProduct }) {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash !== '#guia-de-talles') return
    const frame = requestAnimationFrame(() =>
      document.getElementById('guia-de-talles')?.focus(),
    )
    return () => cancelAnimationFrame(frame)
  }, [hash])
  const [params, setParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string>()
  const colors = Array.from(
    new Map(
      product.variants.map((variant) => [variant.color.slug, variant.color]),
    ).values(),
  )
  const color =
    colors.find((option) => option.slug === params.get('color')) ?? colors[0]
  const variants = product.variants.filter(
    (variant) => variant.color.slug === color?.slug,
  )
  const variant = variants.find((option) => option.id === selectedId)
  const photos = product.photos
    .filter(
      (photo) =>
        (!photo.colorSlug || photo.colorSlug === color?.slug) &&
        (!photo.variantId || photo.variantId === variant?.id),
    )
    .sort((left, right) => {
      const priority = (photo: PublicProduct['photos'][number]) =>
        Number(!!photo.variantId) * 4 +
        Number(!!photo.colorSlug) * 2 +
        Number(photo.role === 'primary')
      return (
        priority(right) - priority(left) || left.sortOrder - right.sortOrder
      )
    })
  const guide = product.sizeGuide
  return (
    <>
      <nav className="product-detail-crumb" aria-label="Migas de pan">
        <Link to="/">Inicio</Link> / <Link to="/shop">Tienda</Link> /{' '}
        {product.name}
      </nav>
      <div className="product-detail-layout">
        <Gallery key={`${color?.slug}:${variant?.id}`} photos={photos} />
        <div className="product-detail-info">
          <p className="collection-eyebrow">
            {product.collections.map((item) => item.name).join(' · ') ||
              product.category.name}
          </p>
          <PageHeading title={product.name} />
          <p className="product-detail-price">
            {formatArs(variant?.priceMinor ?? product.priceMinor)}
            {!variant && product.comparePriceMinor !== null && (
              <>
                {' '}
                <del>{formatArs(product.comparePriceMinor)}</del>
              </>
            )}
          </p>
          <p className="product-detail-description">{product.description}</p>
          <fieldset className="product-detail-field">
            <legend>Color{color && `: ${color.name}`}</legend>
            <div className="product-detail-options">
              {colors.map((option) => (
                <button
                  type="button"
                  key={option.slug}
                  className="product-detail-swatch"
                  style={{ backgroundColor: option.hex ?? undefined }}
                  aria-label={option.name}
                  title={option.name}
                  aria-pressed={color?.slug === option.slug}
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    next.set('color', option.slug)
                    setSelectedId(undefined)
                    setParams(next, { preventScrollReset: true })
                  }}
                />
              ))}
            </div>
          </fieldset>
          <fieldset className="product-detail-field">
            <legend>Talle</legend>
            <div className="product-detail-options">
              {variants.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  className="product-detail-size"
                  aria-pressed={option.id === variant?.id}
                  onClick={() => setSelectedId(option.id)}
                >
                  {option.size}
                </button>
              ))}
            </div>
          </fieldset>
          <p role="status">
            {variant
              ? {
                  available: 'Disponible',
                  low_stock: 'Últimas unidades',
                  out_of_stock: 'Agotado',
                }[variant.availability]
              : variants.length &&
                  variants.every(
                    (option) => option.availability === 'out_of_stock',
                  )
                ? 'Este color está agotado.'
                : 'Elegí un talle para consultar la disponibilidad.'}
          </p>
          <p className="product-detail-notice">
            La compra en línea todavía no está disponible.
          </p>
          {product.details && (
            <details open>
              <summary>Detalles de la prenda</summary>
              <p>{product.details}</p>
            </details>
          )}
          <section
            id="guia-de-talles"
            aria-label="Guía de talles"
            tabIndex={-1}
          >
            {guide ? (
              <MediaDialog
                title={guide.name}
                label="Guía de talles"
                trigger="Guía de talles"
                triggerClassName="product-detail-text-link"
              >
                <PublicImage
                  media={guide.image}
                  alt={guide.image.alt}
                  sizes="(max-width: 760px) 92vw, 720px"
                />
                <div className="product-detail-guide-data">
                  <table>
                    <caption>{guide.name}</caption>
                    <thead>
                      <tr>
                        <th>Talle</th>
                        <th>Medida</th>
                        <th>Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {guide.measurements.map(
                        ({ size, name, value, unit }, index) => (
                          <tr key={`${size}:${name}:${index}`}>
                            <th scope="row">{size}</th>
                            <td>{name}</td>
                            <td>
                              {value} {unit}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </MediaDialog>
            ) : (
              <p>Guía de talles no disponible.</p>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

function Gallery({ photos }: { photos: PublicProduct['photos'] }) {
  const [index, setIndex] = useState(0)
  const photo = photos[index] ?? photos[0]
  return (
    <section
      className="product-detail-gallery"
      aria-label="Galería del producto"
    >
      {photos.length > 1 && (
        <div className="product-detail-thumbs" aria-label="Miniaturas">
          {photos.map((item, i) => (
            <button
              key={`${item.reference}:${i}`}
              type="button"
              aria-label={item.label || `Fotografía ${i + 1}`}
              aria-pressed={photo === item}
              onClick={() => setIndex(i)}
            >
              <PublicImage media={item} alt="" sizes="72px" />
            </button>
          ))}
        </div>
      )}
      <div className="product-detail-photo">
        <PublicImage
          media={photo ?? null}
          alt={photo?.alt ?? ''}
          sizes="(max-width: 900px) 92vw, 50vw"
        />
        {photo && (
          <MediaDialog
            title="Fotografía ampliada"
            label="Ampliar fotografía"
            trigger="Ampliar"
            triggerClassName="product-detail-zoom"
            wide
          >
            <PublicImage
              media={photo}
              alt={photo.alt}
              sizes="(max-width: 760px) 92vw, 1100px"
            />
          </MediaDialog>
        )}
      </div>
      {photo?.caption && (
        <p className="product-detail-caption">{photo.caption}</p>
      )}
    </section>
  )
}
