import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PageHeading } from '../../components/shared/PlaceholderPage'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { selectEntries, sortOptions } from './catalog'
import { collection, essentialPack, formatArs } from './collection'
import { ProductGrid } from './ProductGrid'
import { useCatalog } from './useCatalog'
import './CatalogPage.scss'

type Filter = 'color' | 'talle'

export function CatalogPage() {
  const { data, isPending, isError, refetch } = useCatalog()
  const [params, setParams] = useSearchParams()
  const [expanded, setExpanded] = useState(false)
  const query = params.get('q') ?? ''
  const entries = data ?? []
  const results = selectEntries(entries, params)
  const colors = [
    ...new Map(entries.map(({ color }) => [color.slug, color])).values(),
  ]
  const sizes = [...new Set(entries.flatMap((entry) => entry.sizes))]
  const orders = params.get('orden')
  const sort =
    sortOptions.find(({ value }) => value === orders)?.value ?? 'default'
  const multipleProducts =
    new Set(entries.map(({ product }) => product.id)).size > 1
  const countLabel = multipleProducts
    ? results.length === 1
      ? 'resultado'
      : 'resultados'
    : results.length === 1
      ? 'color'
      : 'colores'

  function toggleFilter(key: Filter, value: string) {
    const updated = new URLSearchParams(params)
    if (updated.getAll(key).includes(value)) updated.delete(key, value)
    else updated.append(key, value)
    setParams(updated, { preventScrollReset: true })
  }

  function clearSearch() {
    const updated = new URLSearchParams(params)
    updated.delete('q')
    setParams(updated, { preventScrollReset: true })
    document.getElementById('contenido')?.focus()
  }

  function clear() {
    setParams({}, { preventScrollReset: true })
  }

  return (
    <>
      <section className="catalog-intro" aria-labelledby="catalog-title">
        <p className="catalog-crumb">
          <Link to="/">Inicio</Link> / Tienda
        </p>
        <p className="collection-eyebrow">{collection.name}</p>
        <div id="catalog-title">
          <PageHeading title="Nuestras remeras" />
        </div>
        <p>
          {collection.tagline} {collection.material}, {collection.origin}.
        </p>
      </section>

      <section className="catalog-content" aria-label="Catálogo">
        <div className="catalog-tools">
          <div className="catalog-controls">
            <span role="status">
              {!isPending && !isError && `${results.length} ${countLabel}`}
            </span>
            <button
              className="catalog-filter-toggle"
              type="button"
              aria-controls="catalog-filters"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              Filtros <span aria-hidden="true">{expanded ? '−' : '+'}</span>
            </button>
          </div>
          <label className="catalog-sort">
            Ordenar por
            <select
              value={sort}
              onChange={(event) => {
                const updated = new URLSearchParams(params)
                if (event.target.value === 'default') updated.delete('orden')
                else updated.set('orden', event.target.value)
                setParams(updated, { preventScrollReset: true })
              }}
            >
              {sortOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {query && (
          <div className="catalog-query">
            <span>Búsqueda: «{query}»</span>
            <button type="button" onClick={clearSearch}>
              Limpiar búsqueda
            </button>
          </div>
        )}

        <div className="catalog-layout">
          <aside
            id="catalog-filters"
            className="catalog-filters"
            data-expanded={expanded}
            aria-label="Filtros del catálogo"
          >
            <div className="catalog-filter-head">
              <strong>Filtrar</strong>
              <button type="button" onClick={clear}>
                Limpiar
              </button>
            </div>
            <fieldset>
              <legend>Color</legend>
              {colors.map(({ slug, name, hex }) => (
                <label className="catalog-color" key={slug}>
                  <input
                    type="checkbox"
                    checked={params.getAll('color').includes(slug)}
                    onChange={() => toggleFilter('color', slug)}
                  />
                  <span
                    className="catalog-swatch"
                    style={{ backgroundColor: hex }}
                    aria-hidden="true"
                  />
                  {name}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Talle</legend>
              <div className="catalog-sizes">
                {sizes.map((size) => (
                  <button
                    type="button"
                    key={size}
                    aria-pressed={params.getAll('talle').includes(size)}
                    onClick={() => toggleFilter('talle', size)}
                  >
                    {size}
                  </button>
                ))}
              </div>
              <Link className="catalog-size-guide" to="/size-guide">
                Guía de talles
              </Link>
            </fieldset>
            <p className="catalog-filter-note">
              Combinaciones de muestra. No indican stock real.
            </p>
          </aside>

          <div className="catalog-results">
            {isPending && <p role="status">Cargando la colección…</p>}
            {isError && (
              <p role="alert">
                La colección no se pudo cargar.{' '}
                <button type="button" onClick={() => void refetch()}>
                  Reintentar
                </button>
              </p>
            )}
            {!isPending &&
              !isError &&
              (results.length ? (
                <ProductGrid entries={results} />
              ) : (
                <div className="catalog-empty">
                  <h2>No encontramos remeras</h2>
                  <p>Probá con otros filtros o cambiá la búsqueda.</p>
                  <button
                    className="button-link collection-cta"
                    type="button"
                    onClick={clear}
                  >
                    Ver colección completa
                  </button>
                </div>
              ))}
          </div>
        </div>
      </section>

      <section className="catalog-pack" aria-labelledby="catalog-pack-title">
        <div>
          <p className="collection-eyebrow">Pack x{essentialPack.quantity}</p>
          <h2 id="catalog-pack-title">Tus esenciales, en un solo pack.</h2>
          <p>
            Combiná colores y talles. {essentialPack.quantity} remeras por{' '}
            {formatArs(essentialPack.priceMinor)}.
          </p>
        </div>
        <ButtonLink className="collection-cta" to="/pack">
          Armar pack x{essentialPack.quantity} <span aria-hidden="true">→</span>
        </ButtonLink>
      </section>
    </>
  )
}
