import { variantStock } from '../catalog/catalog'
import type { CatalogProduct, CatalogVariant } from '../catalog/catalog'
import type { PurchaseSelection } from '../products/purchaseSelection'

export type CartLine = PurchaseSelection
export type LineKey = Pick<CartLine, 'productId' | 'variantId'>
export type CartResult =
  { ok: true; lines: CartLine[] } | { ok: false; message: string }

export const lineKey = ({ productId, variantId }: LineKey) =>
  JSON.stringify([productId, variantId])

export const validQuantity = (quantity: number) =>
  Number.isSafeInteger(quantity) && quantity > 0

export function groupLines(lines: readonly CartLine[]) {
  const byKey = new Map<string, CartLine>()
  for (const { productId, variantId, quantity } of lines) {
    if (!validQuantity(quantity)) return null
    const key = lineKey({ productId, variantId })
    const accumulated = (byKey.get(key)?.quantity ?? 0) + quantity
    if (!validQuantity(accumulated)) return null
    byKey.set(key, { productId, variantId, quantity: accumulated })
  }
  return [...byKey.values()]
}

export interface ResolvedLine {
  selection: CartLine
  product?: CatalogProduct
  variant?: CatalogVariant
  available: number
  issue?: string
}

export function resolveLine(
  selection: CartLine,
  catalog: readonly CatalogProduct[],
): ResolvedLine {
  const product = catalog.find(({ id }) => id === selection.productId)
  const variant = product?.variants.find(({ id }) => id === selection.variantId)
  const available = variantStock(variant)
  if (!product || !variant)
    return {
      selection,
      product,
      available,
      issue: 'Esta variante ya no está en el catálogo.',
    }
  const name = `${product.name} · ${variant.color.name} · Talle ${variant.size}`
  const issue = !validQuantity(selection.quantity)
    ? 'Ingresá una cantidad entera y positiva.'
    : !available
      ? `${name} no está disponible en el inventario simulado.`
      : selection.quantity > available
        ? `${name}: solo hay ${available} unidades en el inventario simulado.`
        : undefined
  return { selection, product, variant, available, issue }
}

export function addLines(
  lines: CartLine[],
  selections: readonly PurchaseSelection[],
  catalog: readonly CatalogProduct[],
): CartResult {
  const next = groupLines([...lines, ...selections])
  if (!selections.length || !next)
    return { ok: false, message: 'Ingresá una cantidad entera y positiva.' }

  const affected = new Set(selections.map(lineKey))
  for (const line of next) {
    if (!affected.has(lineKey(line))) continue
    const { issue } = resolveLine(line, catalog)
    if (issue) return { ok: false, message: issue }
  }
  return { ok: true, lines: next }
}

export function changeLine(
  lines: CartLine[],
  key: LineKey,
  quantity: number,
  catalog: readonly CatalogProduct[],
): CartResult {
  const id = lineKey(key)
  if (!lines.some((line) => lineKey(line) === id))
    return { ok: false, message: 'La prenda ya no está en el carrito.' }

  const selection = { ...key, quantity }
  const { issue } = resolveLine(selection, catalog)
  if (issue) return { ok: false, message: issue }
  return {
    ok: true,
    lines: lines.map((line) => (lineKey(line) === id ? selection : line)),
  }
}
