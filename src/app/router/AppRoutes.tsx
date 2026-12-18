import { lazy, Suspense, useEffect, useRef } from 'react'
import { Outlet, Route, Routes, useLocation } from 'react-router'
import {
  NotFoundPage,
  PlaceholderPage,
} from '../../components/shared/PlaceholderPage'
import { CatalogPage } from '../../features/catalog/CatalogPage'
import { PublicCatalogPage } from '../../features/catalog/PublicCatalogPage'
import { PublicProductPage } from '../../features/products/PublicProductPage'
import { dataConfig } from '../../services/browserData'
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

const AdminBoundary = lazy(async () => ({
  default: (await import('../../features/adminAuth/AdminBoundary'))
    .AdminBoundary,
}))
const AdminTeam = lazy(async () => ({
  default: (await import('../../features/adminAuth/AdminTeam')).AdminTeam,
}))
const AdminMedia = lazy(async () => ({
  default: (await import('../../features/adminAuth/AdminMedia')).AdminMedia,
}))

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
  const real = dataConfig.mode === 'supabase'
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
        <Route
          path="/shop"
          element={real ? <PublicCatalogPage /> : <CatalogPage />}
        />
        <Route
          path="/pack"
          element={real ? <CommerceUnavailable title="Pack" /> : <PackPage />}
        />
        <Route
          path="/cart"
          element={
            real ? <CommerceUnavailable title="Carrito" /> : <CartPage />
          }
        />
        <Route
          path="/checkout"
          element={
            real ? (
              <CommerceUnavailable title="Finalizar compra" />
            ) : (
              <CheckoutPage />
            )
          }
        />
        <Route
          path="/product/:slug"
          element={real ? <PublicProductPage /> : <ProductPage />}
        />
        {storePages.map(({ to, label }) => (
          <Route
            key={to}
            path={to}
            element={
              real && to === '/size-guide' ? (
                <PublicCatalogPage guide />
              ) : (
                <PlaceholderPage title={label} />
              )
            }
          />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route
        path="/admin"
        element={
          real ? (
            <Suspense
              fallback={
                <main id="contenido">
                  <p role="status">Cargando administración…</p>
                </main>
              }
            >
              <AdminBoundary />
            </Suspense>
          ) : (
            <Outlet />
          )
        }
      >
        <Route path="login" element={<AdminPage title="Administración" />} />
        <Route element={<AdminLayout />}>
          <Route path="account" element={<AdminPage title="Mi cuenta" />} />
          <Route
            path="team"
            element={real ? <AdminTeam /> : <AdminPage title="Equipo" />}
          />
          {real && <Route path="media" element={<AdminMedia />} />}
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

function CommerceUnavailable({ title }: { title: string }) {
  return (
    <section className="catalog-intro">
      <h1>{title}</h1>
      <p>
        Esta operación todavía no está disponible para el catálogo en línea.
      </p>
    </section>
  )
}
