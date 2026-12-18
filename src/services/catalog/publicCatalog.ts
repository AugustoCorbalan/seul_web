import { z } from 'zod'
import { CatalogDataError } from './categoryRepository'

const slug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const size = z.string().min(1).max(24)
const money = z.int().nonnegative()
const term = z.object({ slug, name: z.string().min(1) })
const color = term.extend({
  hex: z
    .string()
    .regex(/^#[\da-f]{6}$/i)
    .nullable(),
})
const dimension = z.int().positive()
export const media = z.object({
  reference: z.string().max(512),
  width: dimension,
  height: dimension,
  renditions: z
    .array(z.object({ url: z.string().max(512), width: dimension }))
    .max(3),
})
const photo = media.extend({
  alt: z.string(),
  label: z.string().nullable(),
  caption: z.string().nullable(),
  role: z.string(),
  sortOrder: z.int(),
  colorSlug: slug.nullable(),
  variantId: z.uuid().nullable(),
})
const guide = z.object({
  name: z.string(),
  image: media.extend({ alt: z.string() }),
  measurements: z
    .array(
      z.object({ size, name: z.string(), unit: z.string(), value: z.number() }),
    )
    .max(200),
})
const card = z.object({
  ...term.shape,
  featured: z.boolean(),
  category: term,
  color,
  sizes: z.array(size).max(50),
  priceMinor: money,
  currency: z.literal('ARS'),
  image: media.nullable(),
})
const detail = z.object({
  ...term.shape,
  description: z.string().nullable(),
  details: z.string().nullable(),
  featured: z.boolean(),
  currency: z.literal('ARS'),
  priceMinor: money,
  comparePriceMinor: money.nullable(),
  category: term,
  collections: z.array(term).max(50),
  variants: z
    .array(
      z.object({
        id: z.uuid(),
        size,
        color,
        priceMinor: money,
        availability: z.enum(['out_of_stock', 'low_stock', 'available']),
      }),
    )
    .max(200),
  photos: z.array(photo).max(100),
  sizeGuide: guide.nullable(),
})
const paging = z.object({
  page: z.int().min(1).max(1000),
  pageSize: z.int().min(1).max(50),
})
const list = paging.extend({
  q: z.string().max(100).optional(),
  colors: z.array(slug).max(20),
  sizes: z.array(size.regex(/^[A-Z0-9]+(?:[ ./-][A-Z0-9]+)*$/)).max(20),
  category: slug.optional(),
  collection: slug.optional(),
  sort: z.enum(['default', 'az', 'za']),
})
export type CatalogFilters = z.infer<typeof list>
export type PublicMedia = z.infer<typeof media>
export type PublicCard = z.infer<typeof card>
export type PublicProduct = z.infer<typeof detail>

type Rpc =
  | {
      name: 'list_products'
      args: {
        page: number
        page_size: number
        q?: string
        colors: string[]
        sizes: string[]
        category?: string
        collection?: string
        sort: string
      }
    }
  | { name: 'list_collections'; args: { page: number; page_size: number } }
  | { name: 'get_product'; args: { slug: string } }

export function createPublicCatalog(
  read: (call: Rpc, signal?: AbortSignal) => Promise<unknown>,
) {
  async function resolve<T>(
    schema: z.ZodType<T>,
    call: Rpc,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted()
    let data: unknown
    try {
      data = await read(call, signal)
    } catch {
      signal?.throwIfAborted()
      throw new CatalogDataError('unavailable')
    }
    signal?.throwIfAborted()
    const dto = schema.safeParse(data)
    if (!dto.success) throw new CatalogDataError('invalid_response')
    return dto.data
  }
  async function page<T>(
    item: z.ZodType<T>,
    call: Extract<Rpc, { args: { page: number } }>,
    signal?: AbortSignal,
  ) {
    const result = await resolve(
      paging.extend({
        total: z.int().nonnegative(),
        items: z.array(item).max(50),
      }),
      call,
      signal,
    )
    const { page: expected, page_size: pageSize } = call.args
    if (
      result.page !== expected ||
      result.pageSize !== pageSize ||
      result.items.length !==
        Math.max(
          0,
          Math.min(pageSize, result.total - (expected - 1) * pageSize),
        )
    )
      throw new CatalogDataError('invalid_response')
    return result
  }
  return {
    list(filters: CatalogFilters, signal?: AbortSignal) {
      const valid = list.safeParse(filters)
      if (!valid.success)
        return Promise.reject(new CatalogDataError('invalid_pages'))
      const { page: number, pageSize, ...args } = valid.data
      return page(
        card,
        {
          name: 'list_products',
          args: { ...args, page: number, page_size: pageSize },
        },
        signal,
      )
    },
    detail(value: string, signal?: AbortSignal) {
      return slug.safeParse(value).success
        ? resolve(
            detail.nullable(),
            { name: 'get_product', args: { slug: value } },
            signal,
          )
        : Promise.resolve(null)
    },
    collections(number: number, pageSize: number, signal?: AbortSignal) {
      if (!paging.safeParse({ page: number, pageSize }).success)
        return Promise.reject(new CatalogDataError('invalid_pages'))
      return page(
        term,
        {
          name: 'list_collections',
          args: { page: number, page_size: pageSize },
        },
        signal,
      )
    },
  }
}
