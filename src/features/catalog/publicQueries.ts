import { queryOptions } from '@tanstack/react-query'
import { browserData } from '../../services/browserData'
import type { CatalogFilters } from '../../services/catalog/publicCatalog'

export const initialFilters: CatalogFilters = {
  page: 1,
  pageSize: 20,
  colors: [],
  sizes: [],
  sort: 'default',
}

export function productListOptions(filters: CatalogFilters) {
  return queryOptions({
    queryKey: ['catalog', 'supabase', 'list', filters],
    staleTime: 300_000,
    queryFn: ({ signal }) => browserData.publicCatalog!.list(filters, signal),
  })
}
export function productOptions(slug: string) {
  // Stock shares the response. Prefer the strictest freshness over inventing a stock endpoint.
  return queryOptions({
    queryKey: ['catalog', 'supabase', 'detail', slug],
    staleTime: 15_000,
    queryFn: ({ signal }) => browserData.publicCatalog!.detail(slug, signal),
  })
}
export function taxonomyOptions(
  kind: 'categories' | 'collections',
  page: number,
) {
  return queryOptions({
    queryKey: ['catalog', 'supabase', kind, page],
    staleTime: 900_000,
    queryFn: ({ signal }) =>
      kind === 'categories'
        ? browserData.categories.list(page, 50, signal)
        : browserData.publicCatalog!.collections(page, 50, signal),
  })
}
