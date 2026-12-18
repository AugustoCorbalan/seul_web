import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { dataConfig } from '../../services/browserData'
import hero from '../../../assets/editorial/hero.webp'
import pack from '../../../assets/editorial/pack-x3.webp'
import detail from '../../../assets/products/detalle-dtf.webp'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { collection, essentialPack, formatArs } from '../catalog/collection'
import { ProductGrid } from '../catalog/ProductGrid'
import { useCatalog } from '../catalog/useCatalog'
import { PublicGrid } from '../catalog/PublicCatalogPage'
import { initialFilters, productListOptions } from '../catalog/publicQueries'
import './HomePage.scss'

export function HomePage() {
  const catalog = useCatalog()
  const real = dataConfig.mode === 'supabase'
  const publicCatalog = useQuery({
    ...productListOptions({ ...initialFilters, pageSize: 8 }),
    enabled: real,
  })
  const status = real ? publicCatalog : catalog
  const featured = catalog.data?.filter(({ product }) => product.featured)
  const { quantity, priceMinor, individualPriceMinor } = essentialPack

  useEffect(() => {
    document.title = 'SEÚL — Colección Essentials'
  }, [])

  return (
    <>
      <section className="home-hero" aria-labelledby="hero-title">
        <div className="home-hero-copy">
          <h1 id="hero-title">
            No es solo
            <br /> vestir bien.
          </h1>
          <p>
            Es elegir esenciales que te acompañan, te dan confianza y funcionan
            en tu día a día.
          </p>
          <ButtonLink className="collection-cta" to="/shop">
            Ver colección <span aria-hidden="true">→</span>
          </ButtonLink>
        </div>
        <img
          src={hero}
          alt="Composición editorial de remeras SEÚL"
          width={602}
          height={442}
          fetchPriority="high"
        />
      </section>

      {status.isPending && (
        <p className="home-catalog-status" role="status">
          Cargando la colección…
        </p>
      )}
      {status.isError && (
        <p className="home-catalog-status" role="alert">
          La colección no se pudo cargar.{' '}
          <button type="button" onClick={() => void status.refetch()}>
            Reintentar
          </button>
        </p>
      )}
      {real && publicCatalog.data && (
        <section
          className="home-collection home-section-end"
          aria-labelledby="public-featured-title"
        >
          <div className="home-collection-heading">
            <h2 id="public-featured-title">Colección</h2>
          </div>
          {publicCatalog.data.items.length ? (
            <PublicGrid items={publicCatalog.data.items} editorial />
          ) : (
            <p>No hay productos publicados.</p>
          )}
        </section>
      )}
      {!real && !!featured?.length && (
        <section
          className="home-collection home-section-end"
          aria-labelledby="featured-title"
        >
          <div className="home-collection-heading">
            <p className="collection-eyebrow">{collection.name}</p>
            <h2 id="featured-title">Remeras premium de calce regular</h2>
            <p>{collection.tagline}</p>
          </div>
          <ProductGrid entries={featured} editorial />
        </section>
      )}

      {!real && (
        <section
          className="home-pack home-section-end"
          aria-labelledby="home-pack-title"
        >
          <div className="home-pack-copy">
            <p className="collection-eyebrow">Pack x{quantity}</p>
            <h2 id="home-pack-title">
              Tus esenciales,
              <br /> en un solo pack.
            </h2>
            <p>
              Elegí {quantity} remeras Essential, combiná tus colores favoritos
              y ahorrá.
            </p>
            <ButtonLink className="collection-cta" to="/pack">
              Armar pack x{quantity} <span aria-hidden="true">→</span>
            </ButtonLink>
          </div>
          <img
            src={pack}
            alt="Tres remeras Essential dobladas"
            width={433}
            height={232}
            loading="lazy"
          />
          <div className="home-pack-prices">
            <dl>
              <div>
                <dt>Individual</dt>
                <dd>{formatArs(individualPriceMinor)}</dd>
              </div>
              <div>
                <dt>Pack x{quantity}</dt>
                <dd>{formatArs(priceMinor)}</dd>
              </div>
            </dl>
            <p>
              Ahorrás {formatArs(individualPriceMinor * quantity - priceMinor)}{' '}
              ({formatArs(priceMinor / quantity)} c/u)
            </p>
          </div>
        </section>
      )}

      <section
        className="home-story home-section-end"
        aria-label="Identidad, calidad y materiales"
      >
        <div className="home-story-photo">
          <img
            src={detail}
            alt="Detalle del logo estampado en DTF sobre una remera SEÚL"
            width={560}
            height={384}
            loading="lazy"
          />
        </div>
        <div className="home-story-copy">
          <p>
            Vestir bien
            <br /> no es seguir tendencias,
            <br /> es elegir
            <br /> cómo sentirte, cómo actuar
            <br /> y la confianza
            <br /> que proyectás al mundo.
          </p>
          <p>
            {collection.material}
            <br />
            {collection.origin}
          </p>
        </div>
      </section>
    </>
  )
}
