import type { CatalogProduct } from '../catalog/catalog'
import { addLines, changeLine, lineKey } from './cart'
import type { CartLine, LineKey } from './cart'
import { estimateDelivery } from './cartDelivery'
import type { DeliveryMethod, DeliverySelection } from './cartDelivery'
import type { CartSnapshot } from './cartStorage'

export type CartSource = 'product' | 'pack' | 'cart'
interface Feedback {
  source: CartSource
  message: string
}

export interface CartState extends CartSnapshot {
  drawerOpen: boolean
  feedback?: Feedback
  delivery: DeliverySelection
  quoteError?: string
}

export function initialCart(snapshot: CartSnapshot): CartState {
  return {
    ...snapshot,
    drawerOpen: false,
    delivery: { method: 'shipping', postalCode: '' },
  }
}

type Action =
  | {
      type: 'add'
      selections: readonly CartLine[]
      source: CartSource
      catalog?: readonly CatalogProduct[]
    }
  | {
      type: 'change'
      key: LineKey
      quantity: number
      catalog?: readonly CatalogProduct[]
    }
  | { type: 'remove'; key: LineKey }
  | { type: 'empty' }
  | { type: 'drawer'; open: boolean }
  | { type: 'notice'; message: string }
  | { type: 'dismiss'; source: CartSource }
  | { type: 'method'; method: DeliveryMethod }
  | { type: 'postal'; postalCode: string }
  | { type: 'quote' }

export function cartReducer(state: CartState, action: Action): CartState {
  switch (action.type) {
    case 'add':
    case 'change': {
      const source = action.type === 'add' ? action.source : 'cart'
      if (!action.catalog)
        return {
          ...state,
          feedback: {
            source,
            message: 'Esperá a que se cargue el catálogo para continuar.',
          },
        }
      const result =
        action.type === 'add'
          ? addLines(state.lines, action.selections, action.catalog)
          : changeLine(state.lines, action.key, action.quantity, action.catalog)
      if (!result.ok)
        return { ...state, feedback: { source, message: result.message } }
      return {
        ...state,
        lines: result.lines,
        feedback: undefined,
        drawerOpen: state.drawerOpen || action.type === 'add',
      }
    }
    case 'remove':
      return {
        ...state,
        lines: state.lines.filter(
          (line) => lineKey(line) !== lineKey(action.key),
        ),
        feedback: undefined,
      }
    case 'empty':
      return { ...state, lines: [], feedback: undefined }
    case 'drawer':
      return { ...state, drawerOpen: action.open }
    case 'notice':
      return { ...state, storageNotice: action.message }
    case 'dismiss':
      return state.feedback?.source === action.source
        ? { ...state, feedback: undefined }
        : state
    case 'method':
      return {
        ...state,
        delivery: { ...state.delivery, method: action.method },
        quoteError: undefined,
      }
    case 'postal':
      return {
        ...state,
        delivery: {
          ...state.delivery,
          postalCode: action.postalCode,
          quote: undefined,
        },
        quoteError: undefined,
      }
    case 'quote': {
      const quote = estimateDelivery(state.delivery.postalCode)
      return {
        ...state,
        delivery: {
          ...state.delivery,
          postalCode: quote?.postalCode ?? state.delivery.postalCode,
          quote,
        },
        quoteError: quote
          ? undefined
          : 'Ingresá 4 números o un CPA completo, por ejemplo 5186.',
      }
    }
  }
}
