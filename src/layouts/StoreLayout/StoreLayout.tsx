import { Outlet } from 'react-router'
import { SkipLink } from '../../components/layout/SkipLink'
import { StoreFooter } from './StoreFooter'
import { StoreHeader } from './StoreHeader'
import './StoreLayout.scss'

export function StoreLayout() {
  return (
    <>
      <SkipLink />
      <StoreHeader />
      <main id="contenido" className="store-main" tabIndex={-1}>
        <Outlet />
      </main>
      <StoreFooter />
    </>
  )
}
