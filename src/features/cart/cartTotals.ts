import type { CatalogPack } from '../catalog/catalog'
import type { ResolvedLine } from './cart'

interface PackGroup {
  rule: CatalogPack
  units: number
  unitPrice: number
  uniformPrice: boolean
}

export function calculateCart(lines: readonly ResolvedLine[]) {
  let subtotal = 0
  const groups = new Map<string, PackGroup>()
  for (const { selection, product, issue } of lines) {
    if (issue || !product) continue
    subtotal += product.priceMinor * selection.quantity
    const rule = product.pack
    if (!rule) continue
    const group = groups.get(rule.id) ?? {
      rule,
      units: 0,
      unitPrice: product.priceMinor,
      uniformPrice: true,
    }
    group.units += selection.quantity
    group.uniformPrice &&= group.unitPrice === product.priceMinor
    groups.set(rule.id, group)
  }
  const promotions = [...groups.values()].flatMap(
    ({ rule, units, unitPrice, uniformPrice }) => {
      // The commercial rule for combining different unit prices is still pending.
      if (
        !uniformPrice ||
        !Number.isSafeInteger(rule.quantity) ||
        rule.quantity < 1
      )
        return []
      const packs = Math.floor(units / rule.quantity)
      const discount =
        packs * Math.max(0, unitPrice * rule.quantity - rule.priceMinor)
      return [{ id: rule.id, quantity: rule.quantity, units, packs, discount }]
    },
  )
  const discount = promotions.reduce((sum, offer) => sum + offer.discount, 0)
  return {
    units: lines.reduce((sum, { selection }) => sum + selection.quantity, 0),
    subtotal,
    discount,
    total: subtotal - discount,
    promotions,
  }
}
