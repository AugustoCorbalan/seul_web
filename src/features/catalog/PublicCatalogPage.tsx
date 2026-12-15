import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { PageHeading } from '../../components/shared/PlaceholderPage'
import type { PublicCard } from '../../services/catalog/publicCatalog'
import { sortOptions } from './catalog'
import { formatArs } from './collection'
import { PublicImage } from './publicMedia'
import {
  initialFilters,
  productListOptions,
  taxonomyOptions,
} from './publicQueries'
import './CatalogPage.scss'
import './ProductGrid.scss'

export function PublicGrid({
  items,
  editorial = false,
  guide = false,
}: {
  items: readonly PublicCard[]
  editorial?: boolean
  guide?: boolean
}) {
  return (
    <ul
      className={`product-grid${editorial ? ' product-grid--editorial' : ''}`}
    >
      {items.map(({ slug, name, color, priceMinor, image }) => (
        <li key={`${slug}:${color.slug}`}>
          <Link
            className="product-card"
            to={`/product/${slug}?color=${color.slug}${guide ? '#guia-de-talles' : ''}`}
          >
            <PublicImage
              media={image}
              alt={`${name} ${color.name}`}
              placeholderRatio={editorial ? '1.15' : '4 / 5'}
              sizes={
                editorial
                  ? '(max-width: 760px) 50vw, 25vw'
                  : '(max-width: 900px) 50vw, (min-width: 1280px) 25vw, 33vw'
              }
            />
            <span className="product-card-info">
              <strong>{name}</strong>
              <span className="product-card-color">{color.name}</span>
              <span className="product-card-price">
                {formatArs(priceMinor)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Taxonomy({
  kind,
  title,
  value,
  onChange,
}: {
  kind: 'categories' | 'collections'
  title: string
  value: string
  onChange: (value: string) => void
}) {
  const [page, setPage] = useState(1)
  const query = useQuery(taxonomyOptions(kind, page))
  const items = query.data?.items ?? []
  return (
    <fieldset>
      <legend>{title}</legend>
      <label>
        {title}
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Todas</option>
          {value && !items.some((item) => item.slug === value) && (
            <option value={value}>{value}</option>
          )}
          {items.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {query.isPending && <p role="status">Cargando opciones…</p>}
      {query.isError && (
        <button type="button" onClick={() => void query.refetch()}>
          Reintentar {title.toLowerCase()}
        </button>
      )}
      {page > 1 && (
        <button type="button" onClick={() => setPage(page - 1)}>
          Opciones anteriores
        </button>
      )}
      {page < 1000 &&
        query.data &&
        page * query.data.pageSize < query.data.total && (
          <button type="button" onClick={() => setPage(page + 1)}>
            Más opciones
          </button>
        )}
    </fieldset>
  )
}

export function PublicCatalogPage({ guide = false }: { guide?: boolean }) {
  const [params, setParams] = useSearchParams()
  const [expanded, setExpanded] = useState(false)
  const page = Math.min(
    1000,
    Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1),
  )
  const sort =
    sortOptions.find((item) => item.value === params.get('orden'))?.value ??
    'default'
  const filters = {
    ...initialFilters,
    page,
    sort,
    q: params.get('q')?.trim().slice(0, 100),
    colors: params.getAll('color').slice(0, 20),
    sizes: params.getAll('talle').slice(0, 20),
    category: params.get('category') || undefined,
    collection: params.get('collection') || undefined,
  }
  const query = useQuery(productListOptions(filters))
  function change(key: string, value: string) {
    const updated = new URLSearchParams(params)
    updated.delete(key)
    if (key !== 'page') updated.delete('page')
    if (value) {
      const values =
        key === 'color' || key === 'talle'
          ? value
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean)
              .slice(0, 20)
          : [value]
      for (const part of values) updated.append(key, part)
    }
    setParams(updated, { preventScrollReset: true })
  }
  return (
    <>
      <section className="catalog-intro">
        <p className="catalog-crumb">
          <Link to="/">Inicio</Link> / Tienda
        </p>
        <PageHeading title={guide ? 'Guía de talles' : 'Nuestras remeras'} />
        {guide && <p>Elegí una prenda para consultar su guía publicada.</p>}
      </section>
      <section className="catalog-content" aria-label="Catálogo">
        <div className="catalog-tools">
          <div className="catalog-controls">
            <span role="status">
              {query.data ? `${query.data.total} resultados` : ''}
            </span>
            <button
              className="catalog-filter-toggle"
              type="button"
              aria-controls="catalog-filters"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              Filtros
            </button>
          </div>
          <label className="catalog-sort">
            Ordenar por
            <select
              value={sort}
              onChange={(event) => change('orden', event.target.value)}
            >
              {sortOptions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filters.q && (
          <div className="catalog-query">
            Búsqueda: «{filters.q}»{' '}
            <button type="button" onClick={() => change('q', '')}>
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
              <button type="button" onClick={() => setParams({})}>
                Limpiar
              </button>
            </div>
            <form
              className="catalog-public-filters"
              key={params.toString()}
              onSubmit={(event) => {
                event.preventDefault()
                const values = new FormData(event.currentTarget)
                const next = new URLSearchParams(params)
                next.delete('page')
                for (const key of ['color', 'talle']) {
                  next.delete(key)
                  for (const value of String(values.get(key))
                    .split(',')
                    .map((value) => value.trim())
                    .filter(Boolean)
                    .slice(0, 20))
                    next.append(
                      key,
                      key === 'talle'
                        ? value.toUpperCase()
                        : value.toLowerCase(),
                    )
                }
                setParams(next)
              }}
            >
              <label>
                Colores (separados por comas)
                <input
                  name="color"
                  defaultValue={filters.colors.join(', ')}
                  placeholder="azul-marino, blanco"
                />
              </label>
              <label>
                Talles (separados por comas)
                <input
                  name="talle"
                  defaultValue={filters.sizes.join(', ')}
                  placeholder="M, L"
                />
              </label>
              <button type="submit">Aplicar colores y talles</button>
            </form>
            <Taxonomy
              kind="categories"
              title="Categoría"
              value={filters.category ?? ''}
              onChange={(value) => change('category', value)}
            />
            <Taxonomy
              kind="collections"
              title="Colección"
              value={filters.collection ?? ''}
              onChange={(value) => change('collection', value)}
            />
            {!guide && <Link to="/size-guide">Guía de talles</Link>}
          </aside>
          <div className="catalog-results">
            {query.isPending && <p role="status">Cargando la colección…</p>}
            {query.isFetching && !query.isPending && (
              <p role="status">Actualizando la colección…</p>
            )}
            {query.isError && (
              <p role="alert">
                La colección no se pudo cargar. Revisá los filtros o volvé a
                intentar.{' '}
                <button type="button" onClick={() => void query.refetch()}>
                  Reintentar
                </button>
              </p>
            )}
            {query.data &&
              (query.data.items.length ? (
                <PublicGrid items={query.data.items} guide={guide} />
              ) : (
                <p>
                  {query.data.total
                    ? 'No hay resultados en esta página.'
                    : 'No encontramos remeras.'}
                </p>
              ))}
            {query.data && (
              <nav aria-label="Paginación del catálogo">
                {page > 1 && (
                  <button
                    type="button"
                    onClick={() => change('page', String(page - 1))}
                  >
                    Anterior
                  </button>
                )}{' '}
                {page < 1000 &&
                  page * query.data.pageSize < query.data.total && (
                    <button
                      type="button"
                      onClick={() => change('page', String(page + 1))}
                    >
                      Siguiente
                    </button>
                  )}
              </nav>
            )}
          </div>
        </div>
      </section>
    </>
  )
}
