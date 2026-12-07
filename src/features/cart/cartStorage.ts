import { z } from 'zod'
import { groupLines } from './cart'
import type { CartLine } from './cart'

export const cartStorageKey = 'seul-store.cart'
const version = 1
const schema = z.object({
  version: z.literal(version),
  lines: z.array(
    z.object({
      productId: z.string().min(1),
      variantId: z.string().min(1),
      quantity: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    }),
  ),
})

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>
export interface CartSnapshot {
  lines: CartLine[]
  storageNotice?: string
}

export const storageUnavailable =
  'El navegador no permite guardar el carrito. Podés usarlo durante esta visita.'

export function readCart(
  getStorage: () => StorageAccess = () => window.localStorage,
): CartSnapshot {
  let raw: string | null
  try {
    raw = getStorage().getItem(cartStorageKey)
  } catch {
    return { lines: [], storageNotice: storageUnavailable }
  }
  if (raw === null) return { lines: [] }

  try {
    const parsed = schema.safeParse(JSON.parse(raw))
    const lines = parsed.success && groupLines(parsed.data.lines)
    if (lines) return { lines }
  } catch {
    // Treat invalid JSON like an incompatible schema.
  }
  return {
    lines: [],
    storageNotice:
      'No se pudo restaurar el carrito guardado porque su formato no es válido.',
  }
}

export function writeCart(
  lines: readonly CartLine[],
  getStorage: () => StorageAccess = () => window.localStorage,
) {
  try {
    getStorage().setItem(cartStorageKey, JSON.stringify({ version, lines }))
    return true
  } catch {
    return false
  }
}
