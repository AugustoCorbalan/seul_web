import type { DataConfig } from '../app/config/dataConfig'
import type { CatalogRepository } from '../features/catalog/catalog'
import { fixtureCatalog } from '../features/catalog/fixtures'
import {
  CatalogDataError,
  createCategoryRepository,
} from './catalog/categoryRepository'
import type { createPublicClient } from './supabase/client'
import { createPublicCatalog } from './catalog/publicCatalog'

type SupabaseConfig = Extract<DataConfig, { mode: 'supabase' }>
type PublicClient = ReturnType<typeof createPublicClient>

async function loadPublicClient(config: SupabaseConfig): Promise<PublicClient> {
  const { createPublicClient } = await import('./supabase/client')
  return createPublicClient(config)
}

export function createDataServices(
  config: DataConfig,
  createClient = loadPublicClient,
) {
  if (config.mode === 'mock') {
    return {
      catalog: fixtureCatalog,
      categories: createCategoryRepository(async (page, pageSize) => ({
        items: page === 1 ? [{ slug: 'remeras', name: 'Remeras' }] : [],
        total: 1,
        page,
        pageSize,
      })),
    }
  }

  let pendingClient: Promise<PublicClient> | undefined
  const catalog: CatalogRepository = {
    async listPublished() {
      throw new CatalogDataError('not_integrated')
    },
  }
  const realConfig = config
  async function clientFor(signal?: AbortSignal) {
    pendingClient ??= createClient(realConfig).catch((error: unknown) => {
      pendingClient = undefined
      throw error
    })
    const client = await pendingClient
    signal?.throwIfAborted()
    return client
  }
  const categories = createCategoryRepository(
    async (page, pageSize, signal) => {
      const client = await clientFor(signal)
      const request = client.rpc('list_categories', {
        page,
        page_size: pageSize,
      })
      const { data, error } = await (signal
        ? request.abortSignal(signal)
        : request)
      if (error) throw new CatalogDataError('unavailable')
      return data
    },
  )
  const publicCatalog = createPublicCatalog(async ({ name, args }, signal) => {
    const client = await clientFor(signal)
    const request = client.rpc(name, args)
    const { data, error } = await (signal
      ? request.abortSignal(signal)
      : request)
    if (error) throw error
    return data
  })
  return { catalog, categories, publicCatalog }
}
