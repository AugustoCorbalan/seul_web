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
| `store_settings` | Singleton con contacto comercial?, umbrales interno y público no negativos, `reservation_ttl_minutes` entero positivo default 30, fechas y versión. Referencias a retiro y parámetros operativos de logística se agregan cuando corresponda. |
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
| `admin_members` | F2.2.2 A | UUID propio y vínculo Auth único, opcional antes de la aceptación y obligatorio para estados activo e inactivo. Estado de membresía y de MFA independientes. |
| `admin_audit_events` | F2.2.2 A, ampliación F7 | Evento append-only, actor administrativo u origen de infraestructura, acción, recurso, fecha y correlación. |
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

El umbral público aprobado se almacena en `store_settings.public_low_stock_threshold integer not null default 3` y admite valores no negativos. El umbral interno `low_stock_threshold` conserva default 0 y valor sintético 3. La regla de publicación se especifica en el [plan técnico](14-f2.2-technical-plan.md#disponibilidad-pública-y-límites-iniciales).

El [plan técnico de F2.2](14-f2.2-technical-plan.md) materializa únicamente `admin_members` y `admin_audit_events` de las entidades diferidas en este paso. `media_assets` se extenderá en F2.2.4 con metadatos de Cloudinary e identidades separadas para original restringido y copia pública cuando corresponda. Se conserva la compatibilidad con recursos sintéticos, las cuatro migraciones previas y el total objetivo de **52 entidades**. `media_asset_renditions` queda excluida.

### F2.2.2 A — Modelo administrativo físico

`20261210090000_admin_model.sql` añade las dos entidades a `seul`. El inventario objetivo sigue en 52. El esquema inicial de F2.1 conserva su alcance histórico de 16 tablas; con el Paso A se materializan 18 y quedan 34 diferidas.

La sexta migración añade `invitation_auth_started_at` y `invitation_proof_expires_at` (`timestamptz`), y `invitation_proof_hash` (`bytea` de 32 bytes). Son opcionales. La prueba solo existe en una intención pendiente y vinculada. La aceptación borra la prueba y confirma la transición en una sola transacción. La cancelación borra la prueba y retiene el UUID del recurso en auditoría. Si pudo haber despacho o vínculo, `cancelled` es una etapa reintentable hasta finalizar el borrado. El UUID de aprovisionamiento coincide con el de la invitación. Un trigger de Auth lo reserva desde el INSERT para impedir altas tardías y cambios de procedencia. [Protocolo de incorporación](14-f2.2-technical-plan.md#paso-b--ciclo-de-vida-interno)

| Entidad | Obligatorios y defaults | Opcionales |
| --- | --- | --- |
| `admin_members` | `id uuid` generado, `role text`, `status text` por defecto `invited`, `mfa_status text` por defecto `ready`, `created_at` y `updated_at` timestamptz con `now()`. El trigger compartido mantiene `updated_at`. | `auth_user_id uuid`, `invitation_email text`, `invited_by_member_id uuid`, `invited_at`, `activated_at`, `deactivated_at`, `cancelled_at` y `sessions_valid_after` (fechas timestamptz). La nulabilidad efectiva depende del estado. |
| `admin_audit_events` | `id uuid` generado; `origin`, `action` y `resource_type` text; `resource_id` y `request_id` uuid; `occurred_at` timestamptz con `clock_timestamp()`; `changes jsonb` por defecto objeto vacío. | `actor_member_id uuid`, requerido únicamente para origen `member`. |

- **Identidad.** Separar el ID administrativo del UUID de Auth permite registrar una invitación antes de crear la cuenta. La FK a la PK `auth.users.id` es única y restrictiva. Una vez vinculada, un trigger impide sustituir o quitar la identidad. Una baja es lógica. La eliminación física directa de un usuario vinculado se rechaza y requeriría un procedimiento futuro de privacidad que preserve el historial. La FK de invitante y la FK de auditoría también son restrictivas.
- **Invitación y ciclo.** `invited` y `cancelled` requieren fecha y correo de invitación. El correo debe llegar recortado y en minúsculas. Solo es único entre invitaciones pendientes mediante índice parcial. Después de cancelar, una nueva invitación puede usar ese correo sin borrar la anterior. El correo histórico no autoriza la vinculación y no se sincroniza con cambios de email en Auth. `active` e `inactive` requieren identidad y fecha de activación. Baja y cancelación tienen su fecha exclusiva y cronología válida. `owner`, `admin` y `operator` son los únicos roles; la matriz sigue en el plan.
- **MFA y sesiones.** `mfa_status` distingue `ready` de `recovery_required`. `ready` describe la ausencia de recuperación pendiente; la sesión todavía debe probar MFA y autorización. La recuperación requiere una identidad vinculada, estado activo o inactivo y un corte de sesiones. `sessions_valid_after` es una frontera de servidor reservada al Paso C, que deberá verificar identidad y fecha de creación de la sesión original. El Paso A permite representar el corte y no aplica todavía revocación ni autorización.
- **Auditoría.** Orígenes explícitos `member`, `bootstrap`, `emergency` y `system`. La FK de actor conserva la membresía histórica y los orígenes de infraestructura carecen de actor ficticio. `action` y `resource_type` tienen formato acotado sin un ENUM cerrado. El recurso polimórfico se identifica por tipo/UUID y el request por UUID. El objeto de cambios acepta solo pares antes/después de rol, estado de membresía y estado MFA, con valores enumerados. El contexto estructurado evita cargas HTTP y datos personales de forma directa. Un trigger invocador bloquea UPDATE, DELETE y TRUNCATE con SQLSTATE 55000, según el patrón de inventario. La protección se dirige a roles operativos, con administración de infraestructura fuera de esa frontera.
- **Índices y permisos.** Además de PK, unicidad de Auth y correo pendiente, hay índices de invitante, owners activos, actor/fecha, recurso/fecha y correlación. RLS habilitada sin políticas. Sin grants directos para PUBLIC, anon, authenticated o service_role. Las funciones nuevas de trigger revocan EXECUTE a esos roles y fijan search_path. `seul` sigue fuera de la API.
- **Operaciones internas del Paso B.** `20261210100000_admin_lifecycle.sql` incorpora la frontera de escritura privada y el índice parcial `admin_audit_lifecycle_request_idx` para deduplicar cambios efectivos por operación y correlación. La base vacía es válida. El [plan F2.2](14-f2.2-technical-plan.md) detalla las firmas, estados y manejo de invitaciones. El Paso C debe comprobar la semántica de sesión y probar desactivación, reactivación, reset MFA y reutilización de JWT.

Los [diagramas ER, la auditoría y la propuesta de F2.1.2](13-database-model-audit.md#8-diagrama-entidad-relación) complementan este inventario.


## F2.2.4 Paso B — Modelo físico multimedia

La migración `20261210180000_media_asset_lifecycle.sql` amplía `seul.media_assets` sin agregar entidades. El seed conserva las seis referencias `repo-demo` y el contrato existente mantiene su lista sintética hasta el Paso D. Las FK de `product_images` y `size_guides` conservan `ON DELETE RESTRICT`. Los campos `width`, `height` y `mime_type` representan las dimensiones y el MIME del original Cloudinary verificado o del recurso de repositorio.

| Área | Invariantes del modelo |
| --- | --- |
| Identidad | Un proveedor estable por fila. Para Cloudinary hay cuenta, dos espacios de Public ID propios de SEÚL y dos Asset ID inmutables de proveedor. Los Public ID son únicos por cuenta y espacio. Los Asset ID son globalmente únicos a través de los dos grupos. El tipo de recurso es image y la entrega es authenticated para el original y upload para la copia. Los tipos raw y video detectados durante limpieza no se registran como fotos válidas. |
| Intención | Una por fila, actor referenciado y clave de idempotencia única por actor. Timestamps finitos y emitidos a segundos enteros. La firma tiene una hora de vigencia de proveedor y el vencimiento operativo es igual o anterior. El protocolo versionado fija los parámetros constantes y captura preset, algoritmo, referencia pública de clave, destino y timestamp. |
| Metadatos | Original y copia usan grupos completos al verificarse. Formato canónico jpg, png o webp, hasta 10.000.000 bytes. El original admite hasta 25.000.000 píxeles con multiplicación en bigint. La base comercial admite hasta 1600 px por lado. |
| Ciclo del recurso | `awaiting_upload`, `verified`, `publish_pending`, `published`, `rejected`, `delete_pending`, `deleted`. La publicación requiere copia verificada. El borrado requiere confirmar ausencia de cada identidad reservada antes del cierre. Las filas Cloudinary conservan identidad y evidencia de verificación después de la eliminación física, con un estado terminal. |
| Reconciliación | Fases independientes `first`, `final` y `complete`. No se adelanta a 2 h ni a 24 h. Se conservan fechas de finalización, próximo intento, contador y lease con token pareado. Publicar, rechazar o eliminar físicamente un recurso no cancela el trabajo programado. |
| Acceso | RLS y denegación directa se mantienen. El lector del catálogo conserva solo las anteriores columnas de lectura y su política admite únicamente filas `repo-demo`. Los triggers son invoker y no se conceden como capacidades a clientes o service_role. |

Cuando se asocia una foto o guía Cloudinary, su trigger bloquea la fila de medios. Una transición fuera de los estados asociables verifica las dos FK inversas después de adquirir el mismo bloqueo. Así, si la primera transacción vincula el recurso, la segunda no puede iniciar su eliminación. Si la primera transacción lo retira, la segunda no puede vincularlo. Los cambios de identidad externa usan un bloqueo transaccional común y los índices únicos por grupo, para detectar también duplicados entre original y copia. Las operaciones alcanzadas por esas barreras requieren READ COMMITTED para que las consultas de los triggers puedan observar la transacción que acaba de confirmar.

El Paso C deberá autorizar y revalidar el actor, aplicar la cuota de 30 por 10 minutos bajo concurrencia, reservar el trabajo y verificar el token antes de aceptar resultados, usar un preset versionado sin editarlo en el lugar y conservar resolución de la referencia de clave mientras haya una intención vigente. Deberá comprobar metadatos y ausencia con Admin API, aplicar las transiciones autorizadas, activar o retirar Cron y coordinar el barrido global con las confirmaciones. Los constraints garantizan forma y coherencia temporal. La evidencia de proveedor y las transiciones completas se garantizan transaccionalmente en esas operaciones.

La auditoría se reutiliza con `resource_type=media_asset`, UUID del recurso, acción, responsable o `system` y correlación. Con `changes={}` se pueden registrar operaciones sin ampliar el formato en este paso. Si una operación requiere conservar transiciones multimedia en `changes`, extender su allowlist con dos campos específicos de estado y valores cerrados. El historial no debe contener credenciales, firmas, URLs restringidas ni respuestas crudas del proveedor.
