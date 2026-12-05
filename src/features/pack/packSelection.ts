import { findActiveVariant, variantStock } from '../catalog/catalog'
import type { CatalogProduct } from '../catalog/catalog'
import type { PurchaseSelection } from '../products/purchaseSelection'

export interface PackSlot {
  productId: string
  colorSlug: string
  size?: string
}

type SlotState = 'pending' | 'unavailable' | 'stock' | 'ready'

export function availablePackVariant(
  product: CatalogProduct,
  colorSlug: string,
  size: string,
) {
  const variant = findActiveVariant(product, colorSlug, size)
  if (variant && variantStock(variant)) {
    return variant
  }
}

export function evaluatePack(
  slots: readonly PackSlot[],
  eligible: readonly CatalogProduct[],
  expectedQuantity: number,
) {
  const selections: PurchaseSelection[] = []
  const totals = new Map<string, number>()
  const states = slots.map(({ productId, colorSlug, size }): SlotState => {
    const product = eligible.find((candidate) => candidate.id === productId)
    if (!product || !colorSlug) return 'unavailable'
    if (!size) return 'pending'
    const variant = availablePackVariant(product, colorSlug, size)
    if (!variant) return 'unavailable'

    const key = JSON.stringify([productId, variant.id])
    const quantity = (totals.get(key) ?? 0) + 1
    totals.set(key, quantity)
    if (quantity > variant.availableQuantity) return 'stock'

    selections.push({ productId, variantId: variant.id, quantity: 1 })
    return 'ready'
  })

  return {
    states,
    completed: selections.length,
    selections:
      slots.length === expectedQuantity &&
      selections.length === expectedQuantity
        ? selections
        : undefined,
  }
}
