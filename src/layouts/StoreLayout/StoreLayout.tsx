import { Outlet, useMatch } from 'react-router'
import { SkipLink } from '../../components/layout/SkipLink'
import '../../features/catalog/Collection.scss'
import { StoreFooter } from './StoreFooter'
import { StoreHeader } from './StoreHeader'
import './StoreLayout.scss'

export function StoreLayout() {
  const home = useMatch('/')
  const catalog = useMatch('/shop')
  const product = useMatch('/product/:slug')

  return (
    <>
      <SkipLink />
      <StoreHeader />
      <main
        id="contenido"
        className={
          home || catalog || product
            ? 'store-main store-main--full'
            : 'store-main'
        }
        tabIndex={-1}
      >
        <Outlet />
      </main>
      <StoreFooter />
    </>
  )
}
