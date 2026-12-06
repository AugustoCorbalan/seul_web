# Roadmap operativo para Codex

Completar una tarea por turno; las dependencias y casos AC están en 10-implementation-plan.md. Las decisiones comerciales abiertas bloquean lanzamiento, no scaffolding.

| ID | Tarea | Criterio de salida |
|---|---|---|
| F1.1 | Inicializar Vite/React/TS en raíz existente, npm, Sass, React Router, TanStack Query, RHF, Zod; ESLint, Prettier, Vitest y Testing Library; estructura src acordada | npm install, lint, typecheck, test y build exitosos; README comandos; lockfile; docs y assets intactos |
| F1.2 | Tokens visuales, componentes base, StoreLayout, AdminLayout, rutas placeholder, navegación y footer | Navegación funcional, responsive y teclado, sin overflow; admin identificado como demo sin datos sensibles |
| F1.3 | Home y catálogo visual con fixtures | Comparar V13 desktop/mobile; imágenes locales; ningún producto ficticio adicional |
| F1.4 | Ficha, pack, carrito y checkout visual; Playwright y CI | E2E de navegación y variantes con mocks; sin pagos reales |
| F1.4.1 | Ficha de producto y selección de variantes | Galería, talles, cantidad y selección de compra validada con datos de muestra |
| F1.4.2 | Configurador del pack x3 | Selección de tres variantes y resumen del pack con datos de muestra |
| F1.4.3 | Carrito lateral, página del carrito y persistencia | Selecciones de ficha y pack reflejadas en carrito y preservadas al recargar |
| F1.4.4 | Checkout visual y pruebas de integración | Flujos A–G con Vitest y Testing Library, revisión en Chrome y suite Playwright desktop/mobile incorporada a CI |
| F2.1 | Supabase CLI local y migraciones/seed | Reset reproducible; revisar modelo y restricciones con tests SQL |
| F2.2 | Auth admin, RLS, Storage y cliente | AC-12, autorización negativa/positiva, sin secretos en cliente |
| F3.1 | Admin productos, variantes, fotos y categorías | AC-14; catálogo refleja publicación |
| F3.2 | Inventario y movimientos | AC-13; stock no negativo, auditoría |
| F4.1 | Motor precios, promociones y carrito | AC-01 a AC-03, AC-05; servidor autoritativo |
| F4.2 | Cotización y reservas transaccionales | AC-04, AC-06, AC-07; expiración y concurrencia |
| F5.1 | Checkout y creación de pedidos | snapshots, validación e idempotencia |
| F5.2 | Mercado Pago sandbox, webhooks, conciliación | AC-08 a AC-10, AC-17; verificar documentación vigente |
| F6.1 | Correo Argentino, tracking y retiro | validar capacidades habilitadas; fallback definido; sin tarifas inventadas |
| F6.2 | Seguimiento seguro, email y posventa | AC-11, AC-15, AC-18; enlace seguro, estados y auditoría |
| F7.1 | Admin pedidos/clientes | transiciones autorizadas, historial y datos persistentes |
| F7.2 | Admin promos/configuración/dashboard | métricas reconciliadas, cambios reflejados en tienda |
| F8.1 | QA, accesibilidad, SEO y revisión legal | AC-16 y suite completa, políticas aprobadas, staging |
| F8.2 | Deploy y operación | backups/restauración, monitoreo, dominio, credenciales, aprobación explícita |

F1.1 no requiere proyecto Supabase remoto, credenciales ni implementar páginas definitivas. Elegir versiones compatibles y registrar versiones efectivas en lockfile. No borrar los archivos existentes al inicializar Vite.
