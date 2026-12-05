import { useQuery } from '@tanstack/react-query'
import { toCatalogEntries } from './catalog'
import { fixtureCatalog } from './fixtures'

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog', 'published'],
    queryFn: () => fixtureCatalog.listPublished(),
    select: toCatalogEntries,
    staleTime: 60_000,
  })
}
