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
| F2.1 | Supabase local y bloque inicial de catálogo, inventario, configuración y promociones | Reset reproducible del bloque inicial de 16 entidades. Esquema objetivo restante diferido por dominio |
| F2.1.1 | Auditoría y revisión del modelo relacional | Propuesta documentada en `13-database-model-audit.md` y aprobada antes de escribir migraciones |
| F2.1.2 | Supabase CLI, entorno local y migraciones SQL | Aprobación previa de F2.1.1. CLI y Docker locales, 16 entidades de [05-database-model.md](05-database-model.md) cerradas por defecto y migraciones reproducibles |
| F2.1.3 | Seeds, pruebas SQL y verificación de integridad | Dos resets locales con datos sintéticos equivalentes y dos corridas pgTAP sin residuos. Cobertura del esquema inicial, catálogo, multimedia, inventario, configuración, promociones, seguridad e integridad del seed |
| F2.2 | Auth administrativo, seguridad, Cloudinary e integración React | Completada y aprobada para el alcance local y de CI. Habilitación productiva pendiente |
| F2.2.0 | Consolidación técnica | Aprobada y completada. 52 decisiones documentadas y validaciones prácticas asignadas a sus fases |
| F2.2.1 | Entorno local de integración | Completada. Perfiles reducidos reproducibles con loopback, Mailpit y exclusiones comprobadas |
| F2.2.2 | Identidad y autorización administrativa | Completada y aprobada en el entorno local. Invitaciones, TOTP, revocación, auditoría y protección concurrente del último owner |
| F2.2.3 | Seguridad y superficies API | Completada y aprobada definitivamente para el alcance local |
| F2.2.4 | Infraestructura Cloudinary | Completada para el alcance local tras la auditoría del Paso E. La habilitación y validación remotas quedan pendientes |
| F2.2.5 | Integración con React | Completada para el alcance local, incluidos Turnstile y validación integral del Bloque E |
| F2.2.6 | Validación integral y cierre | Completada y aprobada. `verify`, `database` e `integration` pasaron en Ubuntu hospedado sobre `7381b7e`, con limpieza del piloto comprobada |
| F3.1 | Admin productos, variantes, fotos y categorías | AC-14; catálogo refleja publicación |
| F3.2 | Inventario y movimientos | AC-13; stock no negativo, auditoría |
| F4.1 | Motor precios, promociones y carrito | AC-01 a AC-03, AC-05; servidor autoritativo |
| F4.2 | Cotización y reservas transaccionales | Cabecera mínima de pedido/cliente para FK de reserva. AC-04, AC-06, AC-07 y AC-20; vencimiento de 30 minutos configurable y concurrencia |
| F5.1 | Checkout y creación de pedidos | snapshots, validación e idempotencia |
| F5.2 | Mercado Pago sandbox, webhooks, conciliación | AC-08 a AC-10, AC-17/18. Preferencias, cobros, recuperación atómica y excepciones. Verificar contrato vigente |
| F6.1 | Correo Argentino, tracking y retiro | validar capacidades habilitadas; fallback definido; sin tarifas inventadas |
| F6.2 | Seguimiento seguro, email y recepción de posventa | AC-11 y AC-15. Enlace seguro, alta y estado público de solicitudes, emisión idempotente al centro admin |
| F7.1 | Admin pedidos/clientes | transiciones autorizadas, historial y datos persistentes |
| F7.2 | Admin promos/configuración/dashboard | métricas reconciliadas, cambios reflejados en tienda |
| F7.3 | Seguimiento y resolución administrativa de posventa | AC-21/22. Centro de notificaciones, detalle, contacto externo Gmail y resolución independiente de operaciones financieras y de stock |
| F8.1 | QA, accesibilidad, SEO y revisión legal | AC-16 y suite completa, políticas aprobadas, staging |
| F8.2 | Deploy y operación | backups/restauración, monitoreo, dominio, credenciales, aprobación explícita |

F2.1 quedó validada localmente con dos reconstrucciones equivalentes y 164 pruebas pgTAP aprobadas en cada corrida. El job SQL forma parte del workflow integrado en `main`.

F2.2.5 tiene un [plan de integración frontend aprobado](16-f2.2.5-frontend-integration-plan.md). El Bloque A abarca configuración, cliente y contratos.

F1.1 no requiere proyecto Supabase remoto, credenciales ni implementar páginas definitivas. Elegir versiones compatibles y registrar versiones efectivas en lockfile. No borrar los archivos existentes al inicializar Vite.

El Bloque E cerró la validación local de F2.2. La evidencia está en el [registro de progreso](12-development-progress.md). La preparación remota sigue el [plan de integración](16-f2.2.5-frontend-integration-plan.md).
