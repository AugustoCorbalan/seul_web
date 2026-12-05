import { Link } from 'react-router'
import { productHref } from './catalog'
import type { CatalogEntry } from './catalog'
import { formatArs } from './collection'
import './ProductGrid.scss'

export function ProductGrid({
  entries,
  editorial = false,
}: {
  entries: readonly CatalogEntry[]
  editorial?: boolean
}) {
  return (
    <ul
      className={`product-grid${editorial ? ' product-grid--editorial' : ''}`}
    >
      {entries.map((entry) => {
        const { product, color } = entry
        return (
          <li key={`${product.id}:${color.slug}`}>
            <Link
              to={productHref(entry)}
              className="product-card"
              aria-label={`${product.name} · ${color.name} · ${formatArs(product.priceMinor)}`}
            >
              <img
                {...color.image}
                alt={`${product.name} ${color.name}`}
                loading="lazy"
              />
              <div className="product-card-info">
                <strong>{product.name}</strong>
                <span className="product-card-color">{color.name}</span>
                <span className="product-card-price">
                  {formatArs(product.priceMinor)}
                </span>
                <span className="product-card-arrow" aria-hidden="true">
                  →
                </span>
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
