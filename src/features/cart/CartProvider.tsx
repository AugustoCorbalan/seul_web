import { useEffect, useReducer } from 'react'
import type { PropsWithChildren } from 'react'
import { usePublishedCatalog } from '../catalog/useCatalog'
import { resolveLine } from './cart'
import { deliveryPrice } from './cartDelivery'
import { cartReducer, initialCart } from './cartState'
import { readCart, storageUnavailable, writeCart } from './cartStorage'
import { calculateCart } from './cartTotals'
import { CartContext } from './useCart'
import type { CartContextValue } from './useCart'
import { dataConfig } from '../../services/browserData'

export function CartProvider({ children }: PropsWithChildren) {
  const catalog = usePublishedCatalog()
  const [state, dispatch] = useReducer(cartReducer, undefined, () =>
    initialCart(dataConfig.mode === 'mock' ? readCart() : { lines: [] }),
  )

  useEffect(() => {
    if (dataConfig.mode === 'mock' && !writeCart(state.lines))
      dispatch({ type: 'notice', message: storageUnavailable })
  }, [state.lines])

  const lines = state.lines.map((line) => resolveLine(line, catalog.data ?? []))
  const totals = calculateCart(lines)
  const addMany: CartContextValue['addMany'] = (selections, source) =>
    dispatch({ type: 'add', selections, source, catalog: catalog.data })

  return (
    <CartContext.Provider
      value={{
        state,
        lines,
        totals,
        loading: catalog.isPending,
        catalogError: catalog.isError && !catalog.data,
        retryCatalog: () => {
          void catalog.refetch()
        },
        canCheckout:
          !!catalog.data &&
          lines.length > 0 &&
          !lines.some(({ issue }) => issue) &&
          deliveryPrice(state.delivery) !== undefined,
        add: (selection, source) => addMany([selection], source),
        addMany,
        change: (key, quantity) =>
          dispatch({ type: 'change', key, quantity, catalog: catalog.data }),
        remove: (key) => dispatch({ type: 'remove', key }),
        empty: () => dispatch({ type: 'empty' }),
        openDrawer: () => dispatch({ type: 'drawer', open: true }),
        closeDrawer: () => dispatch({ type: 'drawer', open: false }),
        dismiss: (source) => dispatch({ type: 'dismiss', source }),
        setMethod: (method) => dispatch({ type: 'method', method }),
        setPostalCode: (postalCode) => dispatch({ type: 'postal', postalCode }),
        quote: () => dispatch({ type: 'quote' }),
      }}
    >
      {children}
    </CartContext.Provider>
  )
}
