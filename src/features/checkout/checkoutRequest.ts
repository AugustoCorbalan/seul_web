import type { ResolvedLine } from '../cart/cart'
import { estimateDelivery } from '../cart/cartDelivery'
import type { DeliverySelection } from '../cart/cartDelivery'
import type { PurchaseSelection } from '../products/purchaseSelection'
import type { CheckoutValues } from './checkoutSchema'

type ShippingFields = Extract<CheckoutValues, { method: 'shipping' }>
type Address = Pick<
  ShippingFields,
  | 'province'
  | 'city'
  | 'street'
  | 'number'
  | 'postalCode'
  | 'apartment'
  | 'references'
>

export type CheckoutRequest = {
  items: PurchaseSelection[]
  contact: Pick<CheckoutValues, 'firstName' | 'lastName' | 'email' | 'phone'>
  idempotencyKey: string
} & (
  | { delivery: { method: 'pickup' } }
  | {
      delivery: { method: 'shipping'; address: Address }
      shippingQuoteId: string
    }
)

export function matchingQuote(delivery: DeliverySelection, postalCode: string) {
  const quote = estimateDelivery(postalCode)
  if (
    quote &&
    delivery.quote?.postalCode === quote.postalCode &&
    delivery.quote.amountMinor === quote.amountMinor &&
    delivery.quote.simulated
  )
    return delivery.quote
}

export function prepareCheckout(
  values: CheckoutValues,
  lines: readonly ResolvedLine[],
  delivery: DeliverySelection,
  idempotencyKey: string,
): CheckoutRequest | undefined {
  if (
    !lines.length ||
    lines.some(({ issue, product, variant }) => issue || !product || !variant)
  )
    return
  const { firstName, lastName, email, phone } = values
  const base = {
    items: lines.map(({ selection }) => ({ ...selection })),
    contact: { firstName, lastName, email, phone },
    idempotencyKey,
  }
  if (values.method === 'pickup')
    return { ...base, delivery: { method: 'pickup' } }
  const { province, city, street, number, postalCode, apartment, references } =
    values
  const quote = matchingQuote(delivery, postalCode)
  if (!quote) return
  return {
    ...base,
    delivery: {
      method: 'shipping',
      address: {
        province,
        city,
        street,
        number,
        postalCode,
        ...(apartment && { apartment }),
        ...(references && { references }),
      },
    },
    shippingQuoteId: `demo-${quote.postalCode}`,
  }
}
