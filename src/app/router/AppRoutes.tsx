import { useEffect, useRef } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import {
  NotFoundPage,
  PlaceholderPage,
} from '../../components/shared/PlaceholderPage'
import { CatalogPage } from '../../features/catalog/CatalogPage'
import { AdminBoundary } from '../../features/adminAuth/AdminBoundary'
import { AdminTeam } from '../../features/adminAuth/AdminTeam'
import { CartPage } from '../../features/cart/CartPage'
import { CheckoutPage } from '../../features/checkout/CheckoutPage'
import { HomePage } from '../../features/home/HomePage'
import { PackPage } from '../../features/pack/PackPage'
import { ProductPage } from '../../features/products/ProductPage'
import { AdminLayout } from '../../layouts/AdminLayout/AdminLayout'
import { AdminPage } from '../../layouts/AdminLayout/AdminPage'
import { StoreLayout } from '../../layouts/StoreLayout/StoreLayout'
import {
  adminNavigation,
  footerNavigation,
  storeNavigation,
} from '../config/navigation'

const storePages = [
  ...storeNavigation.filter(({ to }) => to !== '/shop'),
  ...footerNavigation
    .flatMap(({ links }) => [...links])
    .filter(
      ({ to }) =>
        to !== '/pack' && !storeNavigation.some((entry) => entry.to === to),
    ),
]

export function AppRoutes() {
  const { pathname } = useLocation()
  const previousPathname = useRef(pathname)

  useEffect(() => {
    if (previousPathname.current !== pathname) {
      previousPathname.current = pathname
      document.getElementById('contenido')?.focus()
    }
  }, [pathname])

  return (
    <Routes>
      <Route element={<StoreLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/shop" element={<CatalogPage />} />
        <Route path="/pack" element={<PackPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/product/:slug" element={<ProductPage />} />
        {storePages.map(({ to, label }) => (
          <Route
            key={to}
            path={to}
            element={<PlaceholderPage title={label} />}
          />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="/admin" element={<AdminBoundary />}>
        <Route path="login" element={<AdminPage title="Administración" />} />
        <Route element={<AdminLayout />}>
          <Route path="account" element={<AdminPage title="Mi cuenta" />} />
          <Route path="team" element={<AdminTeam />} />
          <Route
            index
            element={<AdminPage title={adminNavigation[0].title} />}
          />
          {adminNavigation.slice(1).map(({ to, title }) => (
            <Route key={to} path={to} element={<AdminPage title={title} />} />
          ))}
          <Route
            path="*"
            element={<AdminPage title="Página no encontrada" notFound />}
          />
        </Route>
      </Route>
    </Routes>
  )
}
