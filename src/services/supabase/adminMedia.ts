import { z } from 'zod'
import { media } from '../catalog/publicCatalog'

const state = z.enum([
  'awaiting_upload',
  'verified',
  'publish_pending',
  'published',
  'rejected',
  'delete_pending',
  'deleted',
])
export const mediaItem = z.object({
  id: z.uuid(),
  state,
  createdAt: z.iso.datetime({ offset: true }),
  delivery: media.nullable(),
})
export const mediaPage = z.object({
  items: z.array(mediaItem).max(50),
  page: z.int().positive(),
  pageSize: z.int().min(1).max(50),
  total: z.int().nonnegative(),
})
export const syntheticIntent = z.object({
  mode: z.literal('synthetic'),
  endpoint: z.literal('https://media-upload.invalid/image/upload'),
  intentId: z.uuid(),
})
export const mediaResult = z.object({ intentId: z.uuid(), state })
