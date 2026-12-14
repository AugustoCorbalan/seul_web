import { z } from 'zod'

export interface Category {
  slug: string
  name: string
}

export interface CategoryPage {
  items: Category[]
  total: number
  page: number
  pageSize: number
}

export interface CategoryRepository {
  list(
    page?: number,
    pageSize?: number,
    signal?: AbortSignal,
  ): Promise<CategoryPage>
}

export class CatalogDataError extends Error {
  constructor(
    readonly code:
      'invalid_pages' | 'unavailable' | 'invalid_response' | 'not_integrated',
  ) {
    super(
      {
        invalid_pages: 'La paginación solicitada no es válida.',
        unavailable: 'El catálogo no está disponible en este momento.',
        invalid_response:
          'El servicio devolvió una respuesta de catálogo inválida.',
        not_integrated:
          'Esta vista todavía no está conectada al catálogo Supabase.',
      }[code],
    )
  }
}

const pagination = z.object({
  page: z.int().min(1).max(1000),
  pageSize: z.int().min(1).max(50),
})
const categoryPageDto = pagination.extend({
  total: z.int().nonnegative(),
  items: z
    .array(z.object({ slug: z.string().min(1), name: z.string().min(1) }))
    .max(50),
})

type ReadCategories = (
  page: number,
  pageSize: number,
  signal?: AbortSignal,
) => Promise<unknown>

export function createCategoryRepository(
  read: ReadCategories,
): CategoryRepository {
  return {
    async list(page = 1, pageSize = 20, signal) {
      if (!pagination.safeParse({ page, pageSize }).success)
        throw new CatalogDataError('invalid_pages')
      signal?.throwIfAborted()
      let response: unknown
      try {
        response = await read(page, pageSize, signal)
      } catch {
        signal?.throwIfAborted()
        throw new CatalogDataError('unavailable')
      }
      signal?.throwIfAborted()
      const dto = categoryPageDto.safeParse(response)
      if (
        !dto.success ||
        dto.data.page !== page ||
        dto.data.pageSize !== pageSize ||
        dto.data.items.length !==
          Math.max(
            0,
            Math.min(pageSize, dto.data.total - (page - 1) * pageSize),
          )
      ) {
        throw new CatalogDataError('invalid_response')
      }
      return dto.data
    },
  }
}
