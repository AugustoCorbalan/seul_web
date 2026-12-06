import { Outlet, useMatch } from 'react-router'
import { SkipLink } from '../../components/layout/SkipLink'
import { CartProvider } from '../../features/cart/CartProvider'
import { CartDrawer } from '../../features/cart/CartDrawer'
import '../../features/catalog/Collection.scss'
import { StoreFooter } from './StoreFooter'
import { StoreHeader } from './StoreHeader'
import './StoreLayout.scss'

export function StoreLayout() {
  const home = useMatch('/')
  const catalog = useMatch('/shop')
  const product = useMatch('/product/:slug')
  const pack = useMatch('/pack')
  const cart = useMatch('/cart')
  const checkout = useMatch('/checkout')

  return (
    <CartProvider>
      <SkipLink />
      <StoreHeader />
      <main
        id="contenido"
        className={
          home || catalog || product || pack || cart || checkout
            ? 'store-main store-main--full'
            : 'store-main'
        }
        tabIndex={-1}
      >
        <Outlet />
      </main>
      <StoreFooter />
      <CartDrawer />
    </CartProvider>
  )
}
