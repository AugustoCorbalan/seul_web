import { createContext, useContext } from 'react'
import type { CartLine, LineKey, ResolvedLine } from './cart'
import type { DeliveryMethod } from './cartDelivery'
import type { CartSource, CartState } from './cartState'
import type { calculateCart } from './cartTotals'

export interface CartContextValue {
  state: CartState
  lines: ResolvedLine[]
  totals: ReturnType<typeof calculateCart>
  loading: boolean
  catalogError: boolean
  retryCatalog: () => void
  canCheckout: boolean
  add: (selection: CartLine, source: CartSource) => void
  addMany: (selections: readonly CartLine[], source: CartSource) => void
  change: (key: LineKey, quantity: number) => void
  remove: (key: LineKey) => void
  empty: () => void
  openDrawer: () => void
  closeDrawer: () => void
  dismiss: (source: CartSource) => void
  setMethod: (method: DeliveryMethod) => void
  setPostalCode: (postalCode: string) => void
  quote: () => void
}

export const CartContext = createContext<CartContextValue | null>(null)

export function useCart() {
  const cart = useContext(CartContext)
  if (!cart)
    throw new Error('CartProvider is required inside the store layout.')
  return cart
}
