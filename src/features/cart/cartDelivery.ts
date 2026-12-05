export const cartLogistics = {
  carrier: 'Correo Argentino',
  simulatedShippingMinor: 650_000,
  pickup: {
    venue: 'Gimnasio Titán',
    address: 'Prudencio Bustos 257, X5186 Alta Gracia, Córdoba',
    priceMinor: 0,
  },
} as const

export type DeliveryMethod = 'shipping' | 'pickup'
export interface DeliverySelection {
  method: DeliveryMethod
  postalCode: string
  quote?: { postalCode: string; amountMinor: number; simulated: true }
}

export function estimateDelivery(
  postalCode: string,
): DeliverySelection['quote'] {
  const normalized = postalCode.trim().toUpperCase()
  if (/^(?:\d{4}|[A-Z]\d{4}[A-Z]{3})$/.test(normalized)) {
    return {
      postalCode: normalized,
      amountMinor: cartLogistics.simulatedShippingMinor,
      simulated: true,
    }
  }
}

export function deliveryPrice({ method, quote }: DeliverySelection) {
  return method === 'pickup'
    ? cartLogistics.pickup.priceMinor
    : quote?.amountMinor
}
