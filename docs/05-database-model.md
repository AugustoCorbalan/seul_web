# Modelo relacional de SEÚL

**F2.1.1 · Modelo objetivo consolidado para aprobación definitiva**

Las reglas aprobadas se registran en [07-business-rules.md](07-business-rules.md). El inventario original de v1.0 y los hallazgos se conservan en [13-database-model-audit.md](13-database-model-audit.md). Este documento define la propuesta estructural y el corte de implementación. Los nombres de campos y las decisiones físicas se validarán al preparar las migraciones.

## Convenciones

UUID interno y PK id salvo clave indicada. SKU y slugs son claves comerciales de texto. Cantidades enteras, efectos monetarios en ARS bigint en centavos y aritmética exacta con límites comprobados. Instantes timestamptz e interpretación comercial America/Argentina/Cordoba. Campos obligatorios salvo indicación ?. FK explícitas, índices de navegación en sus lados referenciantes cuando corresponda y borrado restrictivo para referencias históricas. Archivar catálogo y conservar historiales append-only. Proyecciones públicas explícitas. Los datos sensibles nacen cerrados.

## A. Modelo objetivo

El modelo comprende **52 entidades propias**, **29 originales conservadas más 23 incorporaciones**. Se excluyen tablas administradas por Supabase, vistas, índices y tipos. **16 iniciales y 36 diferidas**. Un PK o FK futuros mencionados en esta especificación forman parte del objetivo y se agregan cuando existan los dos extremos.

### Bloque inicial F2.1 — 16 entidades

| Entidad | Claves, campos e invariantes |
|---|---|
| `categories` | Nombre, slug normalizado único, activo. 1:N productos. Desactivar antes de eliminar. |
| `collections` | Nombre, slug normalizado único, activo. N:M productos. |
| `product_collections` | PK producto/colección, dos FK, orden editorial opcional no negativo. Índice inverso. |
| `products` | FK categoría? y guía?, nombre, slug único, descripción, detalles?, price_minor no negativo, compare_price_minor?, estado draft/published/archived, destacado, fechas. Categoría requerida al publicar. Índices por categoría/estado y publicados/cursor. |
| `product_colors` | FK producto, slug, nombre, hex?, orden. Único producto/slug y clave producto/id para pertenencia. |
| `variants` | FK producto y color del mismo producto, talle normalizado, SKU único, activo, `price_override_minor bigint NULL` no negativo si existe. Único producto/color/talle y clave producto/id. Precio efectivo = override cuando existe, incluido cero, o precio base. |
| `media_assets` | Bucket/ruta únicos, ancho/alto positivos y metadatos. Los recursos compartidos se almacenan una vez. |
| `product_images` | FK recurso y producto. Color? o variante? como ámbitos mutuamente excluyentes, con FK compuestas de pertenencia. Alt, etiqueta?, pie?, orden no negativo y rol. Índice ámbito/orden y principal única por ámbito si se designa. Para el mismo recurso se evita duplicar su presentación. |
| `size_guides` | FK recurso, nombre y alt. Una guía puede compartirse entre productos. |
| `size_guide_measurements` | PK guía/talle/medida, unidad explícita, valor exacto positivo y orden. |
| `inventory` | PK/FK variante, on_hand comercial y reserved. Check `0 ≤ reserved ≤ on_hand`. Disponible derivado. Hasta F4.2 el saldo reservado inicia en cero y las operaciones de reserva permanecen deshabilitadas. |
| `inventory_movements` | FK variante, tipo, deltas físico/reservado, motivo, instante e identidad de operación. Unicidad por efecto y variante; índice variante/fecha/id. Append-only. Solo FKs a padres existentes al crearla. Autoría identificable por contexto técnico limitado y referencias futuras tras incorporar sus padres. |
| `store_settings` | Singleton con contacto comercial?, umbral no negativo, `reservation_ttl_minutes` entero positivo default 30, fechas y versión. Referencias a retiro y parámetros operativos de logística se agregan cuando corresponda. |
| `promotions` | Identidad, nombre, activo, auditoría. 1:N versiones, archivo lógico. |
| `promotion_versions` | FK promoción, número único por promoción, tipo, vigencia, parámetros exclusivos según tipo, acumulación configurable default false, cantidad mínima convencional?, prioridad? y límites?. Rebaja porcentual en puntos básicos válidos, descuento fijo o precio fijo de pack no negativos. Para packs, la cantidad requerida proviene de sus componentes. Toda versión usada y sus componentes son inmutables. |
| `promotion_pack_components` | PK `(promotion_version_id, product_id)`, FK a versión y producto, `required_quantity` entero positivo, índice inverso por producto. Exigir versión de tipo fixed_pack_price y al menos un componente al publicar, mediante operación transaccional o discriminador con FK compuesta más validación de publicación. Fuente de verdad del pack. |

Las fotos por color se comparten entre todos sus talles. Precedencia de presentación propuesta: variante, color y general, con recursos de referencia generales explícitos. La variante tiene 0..1 balance durante preparación y exactamente uno cuando se publica. Una composición de pack duplica instancias completas mediante cantidades, manteniendo la identidad por producto y SKU. La publicación de un pack debe validar componentes y consistencia del tipo antes de permitir uso.

#### Esquema físico del Paso B

| Orden | Migración | Entidades |
| --- | --- | --- |
| 1 | `20261208090000_infrastructure.sql` | Esquema privado `seul`, permisos iniciales y trigger de actualización. |
| 2 | `20261208091000_catalog.sql` | `categories`, `collections`, `media_assets`, `size_guides`, `size_guide_measurements`, `products`, `product_collections`, `product_colors`, `variants`, `product_images`. |
| 3 | `20261208092000_inventory_settings.sql` | `inventory`, `inventory_movements`, `store_settings`. |
| 4 | `20261208093000_promotions.sql` | `promotions`, `promotion_versions`, `promotion_pack_components`. |

- Las claves UUID nuevas usan `gen_random_uuid()` nativo. Se usan `timestamptz`, importes bigint en centavos y cantidades integer. Los estados y formatos usan CHECK locales para permitir cambios versionados sin un ENUM compartido. Slugs ASCII en minúsculas con guiones, SKU en mayúsculas sin espacios exteriores y talles alfanuméricos normalizados en mayúsculas con separadores simples. Los CHECK rechazan escrituras sin normalizar.
- FK restrictivas, discriminadores compuestos para pertenencia y packs, índices de referencias inversas, navegación editorial e historial. Las fotos rechazan ámbitos simultáneos. `NULLS NOT DISTINCT` trata el ámbito general y los ámbitos específicos como claves efectivas al deduplicar recursos y elegir una principal. La vista privada `variant_effective_prices` usa `coalesce` y conserva el override cero.
- `inventory.available` se deriva del balance. Los CHECK temporales del bloque impiden reservas y cambios al saldo reservado. Los movimientos tienen identidad por efecto/variante, signos según tipo y protección de actualización, borrado y truncado por trigger. La configuración admite una sola fila con clave 1. Se crea vacía. Al insertarla, el TTL predeterminado es 30 minutos.
- El archivo lógico utiliza estado y fecha en productos, y desactivación o fecha de archivo según la entidad. Las versiones de promoción validan sus parámetros por tipo, vigencia y cantidades. Un componente referencia una versión de tipo pack mediante FK compuesta. La composición conserva una fila por producto y cada cantidad debe ser positiva.
- Las futuras operaciones transaccionales deberán validar categoría activa, variantes activas, guía y fotografías según las reglas de publicación, balance para cada variante publicada, composición no vacía antes de publicar packs e inmutabilidad de versiones usadas. También deberán mantener balance y movimientos en una transacción, comprobar concurrencia, deduplicar los efectos y agregar las FK de origen cuando existan pedidos, reservas, actores y devoluciones.

### Entidades diferidas — 36 entidades

| Entidad | Fase propuesta | Claves, campos e invariantes |
|---|---|---|
| `admin_members` | F2.2 | PK/FK auth.users, activo, rol autorizado y fechas. Baja lógica inmediata y referencia histórica al actor mediante snapshot mínimo. |
| `admin_audit_events` | F2.2, ampliación F7 | Evento append-only, actor o sistema, acción, recurso, fecha y correlación. Índices actor/fecha y recurso/fecha. |
| `shipping_profiles` | F4.2 | Perfil versionado de peso y dimensiones positivas con unidades explícitas. FK desde variante cuando se habilite cálculo. |
| `promotion_coupons` | F4.1 | FK promoción, código normalizado único, vigencia y topes. Estado y datos privados. |
| `promotion_products` | F4.1 | PK versión/producto, dos FK e índice inverso. Promociones convencionales. |
| `promotion_categories` | F4.1 | PK versión/categoría, dos FK e índice inverso. Promociones convencionales. |
| `promotion_collections` | F4.1 | PK versión/colección, dos FK e índice inverso. Promociones convencionales. |
| `pickup_locations` | F4.2, ampliación F6.1 | Nombre, dirección estructurada, activo, horarios?. Agregar FK opcional desde configuración al definir localización. |
| `shipping_quotes` | F4.2 | Titular opaco, origen, destino mínimo, huella de SKU/cantidades/perfil, fuente, emisión y caducidad posterior. Índices por titular y vencimiento. |
| `shipping_quote_options` | F4.2 | FK cotización, servicio, importe no negativo, moneda, ETA?. Opción única por identidad de servicio acordada dentro de la cotización. |
| `customers` | F4.2/F5.1 | Correo normalizado único, nombre?, teléfono?, fechas. Sin credenciales de comprador. Retención pendiente. |
| `orders` | F4.2/F5.1 | Número único, FK cliente, estado, contacto histórico, método, domicilio u opción de retiro y respectivos snapshots. Envío requiere opción de cotización, retiro requiere snapshot y cargo cero. Total = bruto − descuento + envío. Índices cliente/fecha, estado/fecha. |
| `order_items` | F4.2/F5.1 | FK pedido y variante, cantidad positiva, snapshots de producto/SKU/color/talle, precio ordinario efectivo congelado, descuento y neto. Único pedido/variante en agrupación MVP y clave pedido/id. Conservar segmentos u ordinales de unidad y su neto histórico. |
| `checkout_operations` | F4.2/F5.1 | Ámbito, sujeto opaco, clave, huella canónica, estado, resultado? y FK pedido?. Único ámbito/sujeto/clave. Diferenciar reintento y nueva intención, validar resultado antes de exponerlo. |
| `reservations` | F4.2 | FK orden, estado, creación, expires_at propio, cierre? y causa?. Una activa por pedido mediante índice parcial. Índice de activas por vencimiento. |
| `reservation_items` | F4.2 | PK reserva/variante, FK y cantidad positiva. Igualdad con selección reservada en transacción. Índice inverso por variante. |
| `promotion_redemptions` | F5.1 | FK pedido, promoción/versión y cupón?, estado, descuento, unidades, grupos y fechas. Coherencia de parentesco, único pedido/promoción para aplicación agregada e índice por cupo/estado. |
| `order_promotion_packs` | F5.1 | FK redención y pedido, ordinal de instancia único por redención, versión y snapshot de composición y precio del grupo. Guarda bruto y descuento de la instancia, con descuento entre cero y bruto. |
| `order_item_discounts` | F5.1 | FK línea y redención del mismo pedido e instancia de pack? de la misma redención. Rango de ordinales de unidad, cantidad beneficiada, precio ordinario y centavos asignados. Identidad única por aplicación/línea/rango, con instancia en la identidad cuando existe. Comprobar particiones y suma de descuentos al congelar. |
| `order_events` | F5.1 | FK pedido, actor?, acción, estados?, motivo?, fecha y correlación. Índice pedido/fecha, append-only. |
| `payment_preferences` | F5.2 | FK pedido, ID externo?, estado técnico, fechas y vencimiento?. Preferencia separada del cobro. ID externo único por proveedor si existe. Atributos definitivos y cardinalidad externa sujetos a contrato. |
| `payments` | F5.2 | FK pedido, relación opcional a preferencia como propuesta, proveedor, ID de cobro, estados interno y original, monto, moneda y fechas. Único proveedor/ID externo. Índices pedido/fecha y conciliación. Conservar cobros adicionales. |
| `payment_events` | F5.2 | Evento recibido, proveedor, clave comprobable, recurso, FK cobro?, proceso y tiempos. Unicidad proveedor/evento e índice de reintento. |
| `order_payment_acceptances` | F5.2 | PK/FK pedido, FK pago único del mismo pedido, fecha y efecto de aceptación. Un reconocimiento comercial por pedido. |
| `payment_exceptions` | F5.2 | FK pedido y pago del mismo pedido, evento?, causa, estado de revisión, fechas y resolución?. Unicidad de efecto por cobro y causa según política. |
| `refunds` | F5.2; vínculo a posventa en F6.2/F7.3 | FK cobro y pedido, solicitud? cuando exista, monto positivo, moneda, estado y referencia externa única por proveedor. Operación financiera real. Límite acumulado y verificación del proveedor. |
| `shipments` | F6.1 | FK pedido, servicio, proveedor, ID externo?, tracking?, ubicación privada de etiqueta?, estado y fechas. Identidad externa única si existe, índice pedido. |
| `shipment_events` | F6.1 | FK envío, estado, identidad externa?, instante y correlación. Append-only, deduplicación por identidad comprobable. |
| `tracking_tokens` | F6.2 | FK pedido, hash único, propósito, vigencia y revocación?. Índice pedido/vencimiento. Privado. |
| `notifications` | F6.2 | Cola de comunicaciones a clientes. FK pedido, referencia a evento?, destino mínimo, plantilla, estado, intentos y reintento; clave idempotente única. |
| `return_requests` | F6.2/F7.3 | FK pedido, número único de solicitud, tipo cambio/devolución, motivo, comentario del comprador?, estado new/pending/resolved, creación, primera apertura?, resolución?, admin resolutor?, resultado?, comentario administrativo?, declaración de dinero devuelto e importe? cuando exista. Check de datos exigidos por estado y cronología según BR-07. Índices pedido/fecha y estado/fecha. Historial privado. |
| `return_items` | F6.2/F7.3 | PK solicitud/línea de pedido, FK compuestas para compartir pedido, cantidad solicitada positiva y reemplazo solicitado opcional. Índice por línea. El reemplazo se valida para la prenda y la política aplicable. |
| `return_item_resolutions` | F7.3 | FK a línea de solicitud, cantidad positiva, condición buena/mala? y variante efectivamente entregada?. Admite múltiples segmentos por línea con condiciones y variantes distintas. Suma ≤ unidades solicitadas, validar bajo lock. |
| `return_events` | F6.2/F7.3 | FK solicitud, transición, actor?, fecha, motivo y comentario interno?. Append-only. Registrar primera apertura y resolución. Proyectar al cliente solo estado e hitos permitidos. |
| `admin_notifications` | Base F5.2/F6.2, reutilización F7 | Evento interno, tipo, fecha y clave deduplicadora, referencias de origen tipadas según dominio habilitado. Al agregar solicitudes, FK explícita por solicitud y único efecto de creación. Índice tipo/fecha/id. Sin contacto ni comentarios en el payload de lista. |
| `admin_notification_reads` | Junto con centro admin | PK notificación/admin, dos FK y fecha de lectura. Estado por lector independiente del flujo de solicitud. Índice inverso por admin. |

La fase F4.2 puede introducir el agregado mínimo de pedido y cliente para anchoring de reservas, sin habilitar compra real antes de F5.1. Las fechas indican dependencias de esquema, con el alcance de cada entrega sujeto a roadmap. La diferencia preferencia/cobro es obligatoria. La cardinalidad propuesta local es preferencia 0..N cobros, cobro 0..1 preferencia; las restricciones de correlación se validarán en F5.2 contra el proveedor antes de cerrar el esquema externo.

## B. Relaciones y operaciones que requieren transacción

- **Packs y descuento.** El número de instancias se determina por el componente limitante. Cada instancia identifica sus unidades por línea y ordinal, con unicidad de uso dentro de la misma regla de pack. Las versiones históricas retienen su composición y montos. Las líneas guardan netos históricos por segmentos o unidades y el total de asignaciones debe conciliar al centavo con el pedido y cada aplicación. Para una línea mixta, los segmentos distinguen unidades sin promoción y unidades con distintos netos. El cálculo proporcional exacto se describe en BR-02. La asignación de una devolución a uno de varios netos de un mismo SKU queda pendiente.
- **Stock y cobranza.** Balance y movimientos se actualizan juntos. La suma de detalle activo concilia con reserved. Expiración y pago usan locks en el mismo orden, revalidan el estado bajo lock y escriben efectos idempotentes. Si un pago tardío verificado puede recuperarse, reservar y consumir de nuevo dentro de la misma transacción y reconocer un solo cobro. Si no, registrar excepción y dejar cumplimiento bloqueado. Las preferencias y cobros adicionales permanecen financieros e independientes.
- **Posventa.** Alta de solicitud y notificación van en una transacción. Bloquear líneas del pedido para evitar el exceso por solicitudes activas o cantidades ya atendidas. La primera apertura administrativa cambia new a pending e inserta evento una vez. Marcar la notificación leída por sí sola no cambia la solicitud. Resolver registra comentario, resultado (cambio, devolución, cancelada u otro), fecha y actor, con segmentos por cantidad para condición/reemplazo. Ninguna transición activa operaciones comerciales externas. Ajustes y reembolsos tienen sus propios permisos, idempotencia y vínculo opcional con la solicitud. El importe declarado por admin y el reembolso verificado por proveedor permanecen separados.
- **Exposición.** El inventario, las composiciones no publicadas, PII, eventos, pagos y posventa quedan privados por defecto. Validación estructural por constraints e integridad entre filas por RPC. Roles, proyecciones en `api`, Edge Functions y tokens se habilitan según [08-security-and-rls.md](08-security-and-rls.md). Storage queda diferido.

## Evolución prevista en F2.2

El umbral público aprobado es 3 unidades. El default físico actual de `store_settings.low_stock_threshold` es 0 y el seed sintético inicializa 3. F2.2.3 deberá verificar si ese campo representa tanto stock bajo interno como disponibilidad pública antes de proponer un ajuste físico. La regla de publicación se especifica en el [plan técnico](14-f2.2-technical-plan.md#disponibilidad-pública-y-límites-iniciales).

Tras aprobar el [plan técnico de F2.2](14-f2.2-technical-plan.md), se materializarán únicamente `admin_members` y `admin_audit_events` de las entidades diferidas. La membresía separa identidad de Auth, invitación y estado de autorización. Se prevé auditoría append-only, protección concurrente del último owner y preservación de referencias históricas. `media_assets` se extenderá con metadatos de Cloudinary e identidades separadas para original restringido y copia pública cuando corresponda. Se conserva la compatibilidad con recursos sintéticos, las cuatro migraciones previas y el total objetivo de **52 entidades**. `media_asset_renditions` queda excluida.

Los [diagramas ER, la auditoría y la propuesta de F2.1.2](13-database-model-audit.md#8-diagrama-entidad-relación) complementan este inventario.
