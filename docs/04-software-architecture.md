# Arquitectura de software

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Stack acordado
React + Vite + TypeScript, React Router, TanStack Query, React Hook Form, Zod, Sass y Vercel. Backend Supabase PostgreSQL, Auth, Edge Functions y RLS, con Supabase JS previsto para F2.2. Cloudinary es el proveedor multimedia del catálogo. Supabase Storage se difiere para futuros archivos privados. Una SPA con StoreLayout y AdminLayout y proveedores desacoplados.

```mermaid
flowchart TD
  B[Browser SPA] -->|DTO públicos autorizados| P[PostgREST api]
  P --> DB[(PostgreSQL seul privado)]
  B -->|Admin JWT| A[Supabase Auth]
  B -->|Checkout / tracking / admin operations| E[Edge Functions]
  E -->|Transactional SQL RPC| DB
  B -->|Entrega pública y carga autorizada| S[Cloudinary]
  E -->|Firma, verificación y limpieza| S
  E --> MP[Mercado Pago]
  MP -->|Verified webhook| E
  E --> CA[Correo Argentino]
  E --> M[Email provider]
```

## Organización
```text
src/
  app/{router,providers,config}/
  layouts/{StoreLayout,AdminLayout}/
  components/{ui,layout,shared}/
  features/{home,catalog,products,pack,cart,checkout,orders,admin,promotions,returns}/
  services/{supabase,media,payments,shipping}/
  hooks/ schemas/ styles/ utils/
supabase/
  functions/ migrations/ seed.sql
```

## Límites
Frontend conserva selección y referencias de carrito, no determina precio ni stock. TanStack Query gestiona estado remoto. Edge Functions validan y orquestan; funciones SQL transaccionales protegen invariantes. Adaptadores PaymentProvider y ShippingProvider encapsulan APIs. Auth admin no sustituye autorización de cada operación.

El modelo objetivo se materializa por dominio según [05-database-model.md](05-database-model.md). F2.1 prepara catálogo, medios, guías, inventario y composición versionada del pack en un esquema cerrado. F2.2 prevé Auth administrativo, esquema `api`, Cloudinary y adaptadores mock y reales, según el [plan técnico F2.2](14-f2.2-technical-plan.md). Las migraciones de reservas, cobros, logística y posventa agregan sus referencias cuando se incorporan los padres. Las preferencias y cobros externos se registran independientes del reconocimiento comercial. Las escrituras transaccionales conservan correlación para reconciliar operaciones con proveedores.

Posventa genera una notificación interna en la transacción de alta. El centro administrativo conserva lecturas por usuario y se amplía por evento. La resolución administrativa se limita al dominio de solicitud. El contacto por Gmail se realiza con un enlace externo, y un reembolso real se registra por el mecanismo financiero independiente.

## Ambientes
Perfiles locales reducidos en loopback y Vercel Preview con datos sintéticos, sin acceso a producción. Supabase Cloud se difiere hasta requerir integración remota, con un único entorno remoto productivo inicial. Las migraciones de producción requieren autorización y ejecución controlada. El frontend desplegado continúa como demo hasta el corte comercial autorizado. Para SPA mantener fallback de rutas y evaluar prerender de catálogo para SEO.
