# Arquitectura de software

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Stack acordado
React + Vite + TypeScript, React Router, TanStack Query, React Hook Form, Zod, Sass; Vercel; Supabase PostgreSQL, Auth, Storage, Edge Functions, RLS; Git/GitHub y Supabase CLI. No Redux inicialmente. Una SPA con StoreLayout y AdminLayout. Proveedores de pago y envío desacoplados.

```mermaid
flowchart TD
  B[Browser SPA] -->|Public read RLS| DB[(PostgreSQL)]
  B -->|Admin JWT| A[Supabase Auth]
  B -->|Checkout / tracking / admin operations| E[Edge Functions]
  E -->|Transactional SQL RPC| DB
  B --> S[Storage CDN]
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
  services/{supabase,payments,shipping}/
  hooks/ schemas/ styles/ utils/
supabase/
  functions/ migrations/ seed.sql
```

## Límites
Frontend conserva selección y referencias de carrito, no determina precio ni stock. TanStack Query gestiona estado remoto. Edge Functions validan y orquestan; funciones SQL transaccionales protegen invariantes. Adaptadores PaymentProvider y ShippingProvider encapsulan APIs. Auth admin no sustituye autorización de cada operación.

El modelo objetivo se materializa por dominio según [05-database-model.md](05-database-model.md). F2.1 prepara catálogo, medios, guías, inventario y composición versionada del pack en un esquema cerrado. Auth/RLS y Storage se habilitan en F2.2. Las migraciones de reservas, cobros, logística y posventa agregan sus referencias cuando se incorporan los padres. Las preferencias y cobros externos se registran independientes del reconocimiento comercial. Las escrituras transaccionales se confirman antes de invocar proveedores y conservan correlación para reconciliación.

Posventa genera una notificación interna en la transacción de alta. El centro administrativo conserva lecturas por usuario y se amplía por evento. La resolución administrativa se limita al dominio de solicitud. El contacto por Gmail se realiza con un enlace externo, y un reembolso real se registra por el mecanismo financiero independiente.

## Ambientes
Local, staging y producción separados; migraciones reproducibles, secretos separados, datos de prueba sintéticos. Deploy automatizado con typecheck, lint y pruebas; rollback de frontend y migraciones compatibles. Para SPA configurar fallback de rutas; evaluar prerender de catálogo para SEO.
