export interface PurchaseSelection {
  productId: string
  variantId: string
  quantity: number
}

export type PurchaseSelectionHandler = (selection: PurchaseSelection) => void
