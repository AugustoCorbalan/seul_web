import { queryOptions, useQuery } from '@tanstack/react-query'
import { toCatalogEntries } from './catalog'
import { fixtureCatalog } from './fixtures'

const publishedCatalog = queryOptions({
  queryKey: ['catalog', 'published'],
  queryFn: () => fixtureCatalog.listPublished(),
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
