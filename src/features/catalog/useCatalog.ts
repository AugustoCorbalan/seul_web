import { queryOptions, useQuery } from '@tanstack/react-query'
import { browserData, dataConfig } from '../../services/browserData'
import { toCatalogEntries } from './catalog'

const publishedCatalog = queryOptions({
  queryKey: ['catalog', dataConfig.mode, 'published'],
  queryFn: () => browserData.catalog.listPublished(),
  retry: dataConfig.mode === 'supabase' ? false : undefined,
  enabled: dataConfig.mode === 'mock',
  staleTime: 60_000,
})

export function useCatalog() {
  return useQuery({ ...publishedCatalog, select: toCatalogEntries })
}

export function usePublishedCatalog() {
  return useQuery(publishedCatalog)
}

export function useCatalogProduct(slug: string | undefined) {
  return useQuery({
    ...publishedCatalog,
    select: (products) => products.find((product) => product.slug === slug),
  })
}

export function usePackProducts(packId: string) {
  return useQuery({
    ...publishedCatalog,
    select: (products) =>
      products.filter((product) => product.pack?.id === packId),
  })
}
