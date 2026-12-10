# SEÚL — Auditoría del modelo relacional

**F2.1.1 · Consolidación para aprobación definitiva · 2026-12-06**

Esta auditoría conserva su contexto histórico. Las propuestas de Storage para catálogo y su habilitación en F2.2 fueron reemplazadas por Cloudinary y por el [plan vigente de F2.2](14-f2.2-technical-plan.md). Storage queda diferido para archivos privados.

## 1. Resumen ejecutivo

El modelo de [05-database-model.md](05-database-model.md) cubre las áreas del MVP y es una base útil para el diseño. Antes de escribir migraciones conviene cerrar cuatro invariantes que el documento deja abiertas: impedir sobreventa concurrente, impedir efectos duplicados ante reintentos, vincular de forma verificable la cotización con el pedido y limitar la exposición de datos privados. La auditoría propone conservar todas las entidades existentes e incorporar las relaciones necesarias para compartir fotografías por color, versionar promociones y reconstruir operaciones históricas.

**Aprobado** — UUID y SKU por color/talle, fotos compartidas por color, precio efectivo opcional por variante, ARS en centavos, reserva configurable de 30 minutos y recuperación atómica de pagos tardíos aptos. Pack Essential x3 de composición exacta, tres Essential por $60.000, con variantes libres dentro de cada producto. Acumulación desactivada por defecto. Reparto proporcional y posventa simplificada con notificaciones administrativas y gestión externa. Mercado Pago es el único proveedor. Envío nacional por Correo Argentino y retiro gratuito en Gimnasio Titán, Prudencio Bustos 257, X5186 Alta Gracia, Córdoba. La cotización de $6.500 y el stock de demo son datos de prueba.

**Propuesta** — Los nombres de tablas nuevas, los contratos persistidos, cardinalidades, índices, acciones referenciales y mecanismos de concurrencia siguientes están sujetos a aprobación. Las decisiones comerciales abiertas se enumeran en la sección 12.

## 2. Evaluación y alcance

- Se revisaron AGENTS.md, las especificaciones [00–04](00-overview.md), [modelo](05-database-model.md), [contratos](06-api-contracts.md), [reglas](07-business-rules.md), [seguridad](08-security-and-rls.md), [integraciones](09-external-integrations.md), [plan](10-implementation-plan.md), [roadmap](11-development-roadmap.md) y [registro](12-development-progress.md). Las referencias RF, RNF, BR y AC corresponden a esos documentos.
- En la revisión inicial se inspeccionó F1.4 desde `45d8bcb`. La rama F2.1 se sincronizó después con el merge en `6dd02c2`, que incluye esa implementación completa. La consolidación parte de esa base.
- V13 confirma los recorridos de venta, retiro, seguimiento, stock y posventa. Su búsqueda directa por número y correo, aprobación local, edición administrativa de pago, cálculo sobre todas las prendas y tarifa fija de muestra se contrastaron con RF-06/09/11 y BR-04/06. La arquitectura de producción debe aplicar las reglas documentadas para cada caso.
- La auditoría es conceptual. Quedan pendientes pruebas de ejecución, medición de consultas, verificación de la versión local de PostgreSQL, revisión de capacidades de proveedores y aprobación del modelo.

## 3. Inventario histórico de las 29 entidades originales

Las filas de esta sección conservan el inventario y las recomendaciones de la auditoría inicial como antecedente. En particular, los estados de posventa y los vínculos entre preferencias y cobros se consolidaron posteriormente. Para campos, cardinalidades y fases vigentes, prevalece [05-database-model.md](05-database-model.md).

Convenciones de la propuesta: `id` es PK UUID salvo indicación. Las FK, campos de operación y estados son obligatorios salvo los marcados con `?`. UUID para referencias, `text` para slugs, SKU, identificadores externos, correo y CP, `integer` para unidades, `bigint` para dinero en centavos, `boolean` para banderas, `timestamptz` para instantes y `jsonb` para snapshots versionados. Los estados se restringen con dominios de valores permitidos. Los registros editables tienen `created_at`, `updated_at` y auditoría en operaciones sensibles. «Histórico» significa conservar la fila y restringir el borrado de sus padres mientras esté referenciada. «Público» significa proyección explícita y filtrada.

### Catálogo e inventario

| Entidad y responsabilidad | Claves, cardinalidad y atributos | Integridad e índice | Exposición, archivo y auditoría |
|---|---|---|---|
| `categories` · taxonomía del catálogo | `id`, nombre, slug, activo. Categoría 1:N productos. | Slug normalizado único, nombre no vacío. Índice por estado solo si la consulta lo amerita. | Público con contenido publicado. Desactivar antes de borrar, FK restrictiva. Auditar cambios de publicación. |
| `collections` · agrupación editorial | `id`, nombre, slug, activo. N:M con productos. | Slug único normalizado, nombre no vacío. | Público con contenido publicado. Archivar o desasociar explícitamente. Auditar visibilidad. |
| `product_collections` · pertenencia | PK `(product_id, collection_id)`, dos FK. Orden editorial opcional. | Orden no negativo si existe. Índice inverso por colección y producto. | Proyección pública filtrada por ambos padres. Borrado de asociación permitido por operación de catálogo auditada. |
| `products` · ficha y precio base | `id`, FK categoría, nombre, slug, descripción, detalles?, precio, precio comparativo?, estado, destacado, marcas de tiempo. | Slug único y normalizado, precio no negativo, estado borrador/publicado/archivado. Precio comparativo opcional coherente con el base. Índice categoría/estado y cursor de publicados. | Público si publicado y padre visible. Archivar, conservar referencias. Auditar precio, publicación y archivo. Categoría requerida en publicación, se propone permitir borrador sin categoría. |
| `variants` · unidad vendible | `id`, FK producto, FK al color del mismo producto, talle normalizado, SKU, activo, atributos logísticos opcionales. Producto 1:N. | SKU único bajo normalización acordada, único producto/color/talle, propiedad del color por FK compuesta, talle obligatorio. Índices por producto y combinaciones activas. | Público solo como variante activa de producto publicado. Desactivar y conservar SKU e historia. Auditar cambios. |
| `product_images` · galería | `id`, FK producto, color? o variante?, FK recurso, alt, etiqueta?, pie?, orden, función editorial. Producto 1:N, destino opcional de cada uno de los dos tipos. | Ámbitos excluyentes y FK compuestas que verifican pertenencia. Orden no negativo, principal única por ámbito si se designa, índice por ámbito/orden. | Solo imágenes aprobadas en proyección pública. Retirar vínculo sin eliminar contenido compartido ni expuesto en historias. Auditar publicación y sustitución. |
| `inventory` · balance por SKU | PK/FK `variant_id`, físico, reservado. Variante 1:0..1 durante edición y 1:1 al publicar. | `0 ≤ reserved ≤ on_hand`. Disponible derivado. Índice de PK y acceso admin por SKU. | Privado. Baja con variante, sin borrar historial. Escritura por operación con movimiento y auditoría. |
| `inventory_movements` · libro de movimientos | `id`, FK variante, pedido?, reserva?, línea de devolución?, actor?, tipo, motivo, deltas físico/reservado, instante, referencia a operación. | Deltas enteros, al menos uno distinto de cero, signos compatibles con tipo. Unicidad de efecto por operación/variante/tipo o línea de origen. Índice variante/fecha/id y referencias de origen. | Privado, append-only. Corregir con contramovimiento, mantener referencias y actor auditado. |

### Clientes, pedidos e inventario reservado

| Entidad y responsabilidad | Claves, cardinalidad y atributos | Integridad e índice | Exposición, archivo y auditoría |
|---|---|---|---|
| `customers` · identidad comercial invitada | `id`, correo normalizado, nombre?, teléfono?, marcas de tiempo. Cliente 1:N pedidos. Sin FK a Auth de comprador. | Correo normalizado único, con validación en servidor. Normalización acordada y estable, sin unir alias por reglas del proveedor. | PII privada. Retención o anonimización aprobada mediante operación auditada. Mantener historia independiente de los cambios de perfil. |
| `orders` · compra y entrega históricas | `id`, número, FK cliente, método, estado, contacto snapshot, domicilio? o punto de retiro snapshot?, opción de cotización?, subtotal, descuento, envío, total, moneda y fechas. | Número único, combinación de datos por método, envío cero en retiro, ecuación monetaria, importes no negativos. Índices cliente/fecha, estado/fecha y orden total por fecha/id. | Privado. Conservar tras cancelación. Invitado accede por Edge con token. Registrar transiciones, cambios autorizados y acceso administrativo sensible. |
| `order_items` · líneas históricas | `id`, FK pedido y variante, snapshots de nombre/color/talle/SKU, cantidad, precio unitario, descuento de línea. Pedido 1:N al finalizar. | Cantidad positiva y descuento hasta el bruto de línea. Único pedido/variante en el MVP con agrupación de SKU. Índice por variante y clave de pertenencia para devoluciones. | Histórico privado. Versionar correcciones por operación autorizada, nunca recalcular con catálogo actual. |
| `reservations` · retención temporal de stock | `id`, FK pedido, estado, vencimiento, creación, cierre?, causa?. Pedido 1:N histórico. | Única activa por pedido, vencimiento posterior a creación. Índice parcial por expiración para filas activas. | Privado. Mantener altas y cierres, auditar junto con la operación de stock. |
| `reservation_items` · unidades reservadas | PK `(reservation_id, variant_id)`, dos FK, cantidad. Reserva 1:N en operación válida. | Cantidad positiva, índice inverso por variante. Verificar vs líneas del pedido dentro de la transacción. | Privado histórico. Conservar cuando expira, se libera o se consume. |
| `order_events` · historial de cambios | `id`, FK pedido, actor?, tipo, estado anterior?, estado nuevo?, motivo?, instante, correlación. | Tipos finitos y datos exigidos según tipo. Índice pedido/fecha/id. | Privado append-only. Proyectar al invitado solo hitos aptos. Evitar copiar PII o payloads completos. |
| `tracking_tokens` · permiso de invitado | `id`, FK pedido, hash binario, propósito, emisión, vencimiento, revocación?. Pedido 1:N. | Hash único, longitud fija para algoritmo acordado, vencimiento posterior a emisión, índice pedido y expiración. | Backend exclusivo. Conservar o purgar por plazo aprobado. Auditar emisión/revocación sin token en claro. |

### Pagos, logística, promociones y posventa

| Entidad y responsabilidad | Claves, cardinalidad y atributos | Integridad e índice | Exposición, archivo y auditoría |
|---|---|---|---|
| `payments` · intento de pago | `id`, FK pedido, proveedor, identificador de preferencia?, ID de pago externo?, estado interno, estado externo?, importe, moneda, fechas de proveedor?, fecha de conciliación?. | Unicidad por proveedor e ID externo conocido, incluidos ID de preferencia según su semántica verificada. Índice pedido/fecha y estado/conciliación. Importe y moneda válidos. | Privado histórico. Auditoría por evento verificado. Conservar cobros duplicados detectados para conciliación. |
| `payment_events` · recepción y procesamiento | `id`, proveedor, clave externa, pago?, ID de recurso, recepción, estado de proceso, intentos y correlación. Pago 1:N cuando se identifica. | Único proveedor/clave de evento. Índices por recurso, pago y estado/fecha de reintento. Identidad de evento distinta de identidad de pago. | Backend, historial durable. Payload mínimo y retención limitada. Registro de fallo sin secretos ni PII innecesaria. |
| `shipments` · expedición y seguimiento | `id`, FK pedido, proveedor, servicio, ID de envío externo?, tracking?, ruta privada de etiqueta?, estado, fechas. Pedido 1:N histórico. | ID externo único por proveedor cuando exista. Índices pedido/fecha y proveedor/tracking. Validar pedido de envío y pago reconocido. | Privado, seguimiento mínimo por token. Auditar cambios de estado y etiqueta. Retiro no requiere envío ficticio. |
| `promotions` · identidad comercial de promoción | `id`, nombre, activo y auditoría. Reglas de cálculo en versión propuesta. | Estado válido y nombre no vacío. Índice para activas según carga. | Beneficios publicados por proyección. Archivar sin borrar versiones aplicadas. |
| `promotion_products` · elegibilidad por producto | PK `(promotion_version_id, product_id)`, dos FK. | Índice inverso por producto. Una versión publicada queda inmutable. | Privado para cálculo. Archivar versión o crear una nueva. |
| `promotion_categories` · elegibilidad por categoría | PK `(promotion_version_id, category_id)`, dos FK. | Índice inverso por categoría. Deduplicar elegibles al combinar ámbitos. | Privado para cálculo. Versionar cambios. |
| `promotion_collections` · elegibilidad por colección | PK `(promotion_version_id, collection_id)`, dos FK. | Índice inverso por colección. Evitar doble descuento por pertenencia repetida. | Privado para cálculo. Versionar cambios. |
| `promotion_redemptions` · aplicación y cupo | `id`, FK promoción/versión, pedido, cupón?, estado, descuento aplicado, grupos, unidades calificadas y fechas. Pedido y promoción 1:N hacia redenciones. | Única por promoción/pedido para una aplicación agregada con grupos repetidos. FK de versión a promoción. Índices por estado y versión/cupón. | Privado histórico. Auditar reserva, consumo y liberación del cupo. |
| `return_requests` · solicitud posventa | `id`, FK pedido, tipo, motivo, estado, resolución?, fechas. Pedido 1:N. | Motivo requerido, resolución con comentario y estados new/pending/resolved según la consolidación. Índices por pedido/fecha y estado/fecha. | Privado, invitado por Edge. Mantener historial y actor mediante eventos. |
| `return_items` · unidades solicitadas | PK `(return_id, order_item_id)`, `order_id` para FK compuestas de pertenencia, unidades solicitadas y aceptadas?. | Misma orden en solicitud y línea. Cantidad positiva y aceptada entre cero y solicitada. Índice línea de compra. Límite acumulado transaccional. | Privado histórico. Reposición auditada solo al evaluar recepción. |
| `refunds` · devolución de dinero | `id`, FK pago y devolución?, pedido para comprobar pertenencia, importe, moneda, ID externo?, estado y fechas. Pago 1:N. | Importe positivo, ID externo único por proveedor, índice pago/estado y devolución. Tope acumulado transaccional. | Privado histórico. Conciliar y auditar confirmación, rechazo y diferencias. |
| `notifications` · cola de envíos | `id`, FK pedido, referencia de evento?, tipo/plantilla, destino, estado, intentos, clave idempotente, siguiente intento, envío?, ID externo?. | Clave única, intentos no negativos, índice parcial por estado/fecha de ejecución. | Backend. Retención limitada de destino y errores, historial de intentos sin cuerpo de correo. |
| `store_settings` · parámetros operativos | PK singleton fija, contacto público?, FK de retiro por defecto?, umbral, referencia a configuración logística/fallback?, versión y fechas. | PK y check para fila única, umbral no negativo, parámetros de tarifa solo bajo configuración aprobada. | Proyección pública de campos permitidos. Versionar y auditar cambios sensibles. |
| `admin_members` · autorización administrativa | PK/FK `user_id` a `auth.users`, activo, rol, alta/baja y actor autorizante?. Auth 1:0..1 membresía. | Rol restringido a catálogo de permisos aprobado. PK suficiente para verificación por usuario. | Privado. Baja lógica inmediata. Conservar actor histórico aun cuando una cuenta se elimine, mediante identidad de auditoría separada o snapshot sin PII innecesaria. Alta y cambios por operación privilegiada auditada. |

## 4. Hallazgos y contradicciones

| ID | Severidad | Hallazgo y consecuencia |
|---|---|---|
| H01 | Crítico | `inventory.reserved` y el detalle de reservas pueden divergir. El check del balance solo protege una fila. Dos checkouts, un ajuste o una carrera aprobación/expiración pueden producir sobreventa si operan por separado. BR-03, RNF-05, AC-04/08/09/13. |
| H02 | Crítico | `create-checkout` y `retry-payment` exigen idempotencia, pero el modelo solo explicita claves en movimientos y notificaciones. Deduplicar un webhook por evento tampoco evita aplicar dos eventos distintos sobre un mismo cobro. RF-09, BR-05, AC-08/17. |
| H03 | Crítico | RLS sobre filas publicadas no limita por sí sola columnas, vistas, RPC ni Storage. Si se replica el lookup directo de V13 se expone acceso a datos por número y correo. RNF-04/10, RF-11 y AC-11/12. |
| H04 | Alto | La API devuelve opciones de envío y caducidad, pero el modelo carece de cotizaciones y de una opción seleccionada. Un CP sintácticamente válido o un ID de demo no prueban cobertura, vigencia ni correspondencia con artículos y destino. RF-07, BR-06, AC-06/07. |
| H05 | Alto | La galería acepta solo foto de producto o por variante. Copiar referencias por talle duplica asociaciones de un mismo color y la pertenencia variante/producto queda declarativa si solo hay FK separadas. RF-01/03/17. |
| H06 | Alto | `promotions.type` y `value_minor` no distinguen rebaja fija de precio final por grupo. El modelo tampoco conserva versión ni reparto por línea. Un cupón junto a una regla mutable dificulta resolver topes, repetición y devolución histórica. RF-06/21, BR-01/02/07. |
| H07 | Alto | Las FK simples de devolución y reembolso permiten referencias cruzadas entre pedidos. Faltan límites acumulados que incluyan solicitudes o reembolsos en curso y reposición separada. RF-13/23, BR-07, AC-15/18. |
| H08 | Alto | Falta definir qué cobro aprobado confirma el pedido cuando existen varios intentos. El estado, los IDs externos, la conciliación y una excepción de pago tardío requieren persistencia y trazabilidad propias. RF-09/10/19, BR-04/05. |
| H09 | Medio | `name`/correo normalizado y snapshots carecen de formato y retención explícitos. `expiration` en la tabla de API y `expiresAt` en el ejemplo necesitan un nombre común y una separación entre caducidad de reserva, cotización y preferencia. RNF-07/10, RF-08/20. |
| H10 | Medio | Faltan dimensiones, metadatos de fotos, guías de talle ordenadas, perfil de embalaje y separación de configuración pública y privada. RF-03/07/22, RNF-03. |
| H11 | Medio | `payment_events.status` mezcla potencialmente estado de procesamiento y del proveedor. Sin historial por dominio, un evento atrasado podría hacer retroceder un estado o un reintento podría duplicar la notificación. BR-04/05, RF-14. |
| H12 | Bajo | El diagrama de origen omite inventario de relaciones puente y vínculo de pago a eventos. El orden de talles, cursor estable y semántica de archivado necesitan convención explícita para proyecciones consistentes. |

## 5. Entidades y atributos incorporados

El modelo objetivo tiene **52 entidades propias**. Conserva **29 originales**, suma **17 incorporaciones de la auditoría inicial** y **6 de la consolidación**. Se materializan **16 en F2.1** y **36 se difieren**. La enumeración y los atributos vigentes están en [05-database-model.md](05-database-model.md).

| Propuesta | Forma y propósito |
|---|---|
| `product_colors` | UUID, FK producto, slug, nombre, hex opcional y orden. Único `(product_id, slug)` y clave compuesta `(product_id,id)`. Permite compartir presentación por color. La variante sigue siendo el SKU y la clave de stock. |
| `media_assets`, `size_guides`, `size_guide_measurements` | Recurso identificado por bucket/ruta, dimensiones positivas y metadatos. Guía opcional del producto con FK a recurso, texto alternativo y mediciones en una unidad explícita. PK compuesta guía/talle/medida, valor positivo, orden opcional. Reutilizar un recurso cuando se comparte foto. Separar guías estructuradas de evidencia histórica de venta. |
| `promotion_versions`, `promotion_coupons` | Versión única por promoción/número con vigencia, tipo, parámetros de pack o descuento, requisitos y prioridad. Códigos normalizados únicos, privados, con límites y vigencia opcionales. Los ámbitos pertenecen a la versión. Prioridad y apilado son datos de configuración sujetos a BR-02. |
| `order_item_discounts` | Asignaciones monetarias por línea, redención y pack cuando corresponda. Guarda cantidad y rango de unidades beneficiadas, precio ordinario y centavos. FK del mismo pedido e identidad única por asignación. |
| `checkout_operations` | UUID, ámbito de operación, sujeto opaco, clave, huella canónica, estado, resultado?, FK pedido?, fechas. `UNIQUE(scope, subject, key)`. Usar para alta de checkout, reintentos y efectos donde corresponda. Una clave nueva puede representar una intención nueva. |
| `shipping_quotes`, `shipping_quote_options` | Cabecera privada con destino normalizado mínimo, origen, huella de SKU/cantidades y perfil de embalaje, titular opaco, fuente/proveedor, emisión y caducidad. Opciones 1:N con servicio, costo, moneda y plazo? si existe. El pedido referencia la opción elegida y congela monto/servicio. |
| `pickup_locations`, `shipping_profiles` | Punto de retiro con nombre, dirección estructurada, horarios opcionales y activo. Perfil de embalaje con peso y dimensiones positivas en unidades explícitas, versionado. Autorizar proyección pública del primero y uso interno del segundo. La versión cotizada queda en la huella. |
| `order_payment_acceptances`, `payment_exceptions` | PK/FK pedido y pago único que pertenece al pedido, con fecha de reconocimiento. Excepciones privadas referenciadas a intento o evento con causa, resolución y correlación. Permiten conservar varios cobros confirmados por el proveedor y reconocer uno para la entrega. |
| `shipment_events`, `return_events`, `admin_audit_events` | Historial privado append-only por padre, con instante, actor/sistema, cambio, motivo y correlación. Índice padre/fecha. Para eventos externos, deduplicación por proveedor e identidad comprobable. Admin registra cambio de privilegios, catálogo y configuración sin copiar PII innecesaria. |

Las **6 incorporaciones de la consolidación** son `promotion_pack_components` (composición exacta por versión), `order_promotion_packs` (instancia congelada y snapshot), `payment_preferences` (intento separado del cobro), `return_item_resolutions` (condición y reemplazo por cantidad), `admin_notifications` (evento interno reutilizable) y `admin_notification_reads` (lectura por administrador).

## 6. Recomendaciones y justificación

1. **Publicación transaccional.** Permitir borradores incompletos y validar categoría visible, precio, variante activa con inventario y foto apta al publicar. Definir precedencia de galería variante → color → general, con fotos de referencia generales explícitas y deduplicación por recurso. Usar color/talle normalizados para claves y etiquetas libres para presentación. Archivar por defecto y prohibir reutilización accidental de SKU. Agregar alias de slug solo si se aprueba permitir cambios que rompan enlaces.
2. **Reserva y efectos atómicos.** Agrupar SKU y bloquear filas en orden estable. Usar la misma jerarquía de locks en alta, consumo, liberación, expiración, ajuste y reposición. Dentro de una transacción, verificar disponibilidad y actualizar balance, detalle, estado y movimientos. El estado terminal solo se establece desde `active`. Una carrera aprobación/expiración tendrá un ganador y el pago tardío se deriva a conciliación si corresponde. Corregir divergencias por operación auditada y contrastar reservado con el detalle activo.
3. **Promoción versionada.** Modelar `percentage`, `fixed_discount` y `fixed_pack_price` con campos exclusivos. Los ámbitos convencionales se deduplican. Un pack se forma con la composición obligatoria y su componente limitante, sin sustitución de productos. Congelar instancias y asignaciones proporcionales por unidad según BR-02. Una versión usada permanece inmutable.
4. **Checkout en etapas recuperables.** En una transacción, validar identidad de cotización, recalcular, reservar recursos, emitir número y congelar snapshots; registrar intención de generar preferencia. Hacer la llamada externa después del commit con correlación y mecanismo idempotente disponible, y persistir resultado en otro paso. Si el proveedor respondió y el proceso cayó antes de guardar, reconciliar antes de reintentar. La misma clave y huella recuperan la operación; un contenido distinto con la misma clave devuelve conflicto. Autorizar lectura del resultado con contexto invitado, independientemente de la clave.
5. **Pago y posventa.** Verificar el proveedor y reconocer un cobro por pedido. La recuperación tardía apta crea y consume una nueva reserva atómicamente. Mantener excepciones y cobros adicionales. Bloquear líneas para verificar cantidades retornables. Las solicitudes transitan por new, pending y resolved. El contacto es externo. Resolver solo registra la decisión y no ejecuta operaciones de stock, entrega ni pago. Las devoluciones se valoran sobre netos históricos.
6. **Privacidad y reproducción histórica.** Guardar snapshots tipados o versionados de contacto, destino, retiro, catálogo, costos y regla aplicada. Usar campos relacionales para datos consultados con frecuencia y JSON mínimo para snapshots. El pedido congelado debe sobrevivir a cambios de producto, domicilio, estado de clientes y configuración. Minimizar información en logs e índices; tratar el borrado de PII como proceso de retención autorizado.

## 7. Modelo relacional revisado como propuesta

El catálogo conserva precio base en producto e inventario por variante. `product_colors` normaliza fotografía y color. `variants.price_override_minor bigint NULL` toma precedencia si existe. El pedido captura el precio ordinario efectivo y el neto por unidad o segmento después de descuentos. Para publicar se verifican relaciones mínimas en transacción. Para cotizar, el servidor usa el balance disponible, catálogo vigente y versiones de promociones. Para comprar, congela composición, grupos y asignaciones. La compra de invitado no agrega usuario de Auth.

Cada pedido tiene un método inequívoco. Envío exige domicilio histórico y opción válida de envío. Retiro exige snapshot de localización, sin domicilio de envío y con cargo cero. Una cotización vigente se valida por titular, destino y contenido canónico del carrito. El servicio se selecciona por opción inequívoca. El modelo puede representar más de un intento de envío y más de una reserva histórica por pedido. Los disparadores de eventos y transiciones son propuestas de integridad, diferenciadas del orden de implementación del roadmap.

Para cerrar el contrato antes de la fase de integración, especificar si el identificador del cliente apunta a una opción directamente o viaja junto con `shippingQuoteId`. El resumen de `cart-quote` puede persistirse si se emite una referencia reutilizable. En ese caso requiere sujeto, huella del carrito, vigencia y versión de reglas o del precio cotizado. La presentación previa no reserva stock. La operación de checkout vuelve a validar y responde con el cambio cuando ya no puede respetar la cotización o los importes esperados.

Preferencia y cobro tienen registros separados. Se propone preferencia 0:N cobros, con asociación opcional del cobro mientras se verifica la correlación. Se conserva un reconocimiento comercial por pedido y un registro por cada cobro observado. La cardinalidad e identidad externa definitivas se verifican con el contrato del proveedor.

## 8. Diagrama entidad-relación

### Catálogo, inventario y promociones

```mermaid
erDiagram
  CATEGORIES o|--o{ PRODUCTS : clasifica
  PRODUCTS ||--o{ PRODUCT_COLLECTIONS : pertenece
  COLLECTIONS ||--o{ PRODUCT_COLLECTIONS : agrupa
  PRODUCTS ||--o{ PRODUCT_COLORS : ofrece
  PRODUCTS ||--o{ VARIANTS : contiene
  PRODUCT_COLORS ||--o{ VARIANTS : identifica
  PRODUCTS ||--o{ PRODUCT_IMAGES : muestra
  PRODUCT_COLORS o|--o{ PRODUCT_IMAGES : comparte
  VARIANTS o|--o{ PRODUCT_IMAGES : especifica
  MEDIA_ASSETS ||--o{ PRODUCT_IMAGES : recurso
  MEDIA_ASSETS ||--o{ SIZE_GUIDES : ilustra
  SIZE_GUIDES o|--o{ PRODUCTS : describe
  SIZE_GUIDES ||--o{ SIZE_GUIDE_MEASUREMENTS : detalla
  SHIPPING_PROFILES o|--o{ VARIANTS : embala
  VARIANTS ||--o| INVENTORY : balance
  VARIANTS ||--o{ INVENTORY_MOVEMENTS : registra
  PROMOTIONS ||--o{ PROMOTION_VERSIONS : versiona
  PROMOTION_VERSIONS ||--o{ PROMOTION_PACK_COMPONENTS : compone
  PRODUCTS ||--o{ PROMOTION_PACK_COMPONENTS : requerido
  PROMOTIONS ||--o{ PROMOTION_COUPONS : habilita
  PROMOTION_VERSIONS ||--o{ PROMOTION_PRODUCTS : alcanza
  PROMOTION_VERSIONS ||--o{ PROMOTION_CATEGORIES : alcanza
  PROMOTION_VERSIONS ||--o{ PROMOTION_COLLECTIONS : alcanza
  PRODUCTS ||--o{ PROMOTION_PRODUCTS : elegible
  CATEGORIES ||--o{ PROMOTION_CATEGORIES : elegible
  COLLECTIONS ||--o{ PROMOTION_COLLECTIONS : elegible
```

### Checkout, pago, entrega y posventa

```mermaid
erDiagram
  CUSTOMERS ||--o{ ORDERS : realiza
  ORDERS o|--o{ CHECKOUT_OPERATIONS : correlaciona
  ORDERS ||--|{ ORDER_ITEMS : contiene
  VARIANTS ||--o{ ORDER_ITEMS : referencia
  ORDERS ||--o{ RESERVATIONS : retiene
  RESERVATIONS ||--|{ RESERVATION_ITEMS : detalla
  VARIANTS ||--o{ RESERVATION_ITEMS : reserva
  RESERVATIONS o|--o{ INVENTORY_MOVEMENTS : origina
  SHIPPING_QUOTES ||--|{ SHIPPING_QUOTE_OPTIONS : ofrece
  SHIPPING_QUOTE_OPTIONS o|--o{ ORDERS : selecciona
  PICKUP_LOCATIONS o|--o{ ORDERS : referencia
  PICKUP_LOCATIONS o|--o| STORE_SETTINGS : predeterminada
  PROMOTION_VERSIONS ||--o{ PROMOTION_REDEMPTIONS : aplica
  PROMOTION_COUPONS o|--o{ PROMOTION_REDEMPTIONS : utiliza
  ORDERS ||--o{ PROMOTION_REDEMPTIONS : obtiene
  PROMOTION_REDEMPTIONS ||--o{ ORDER_PROMOTION_PACKS : instancia
  ORDER_ITEMS ||--o{ ORDER_ITEM_DISCOUNTS : reparte
  PROMOTION_REDEMPTIONS ||--o{ ORDER_ITEM_DISCOUNTS : distribuye
  ORDER_PROMOTION_PACKS o|--o{ ORDER_ITEM_DISCOUNTS : asigna
  ORDERS ||--o{ PAYMENT_PREFERENCES : inicia
  PAYMENT_PREFERENCES o|--o{ PAYMENTS : correlaciona
  ORDERS ||--o{ PAYMENTS : recibe
  PAYMENTS o|--o{ PAYMENT_EVENTS : vincula
  ORDERS ||--o| ORDER_PAYMENT_ACCEPTANCES : reconoce
  PAYMENTS ||--o| ORDER_PAYMENT_ACCEPTANCES : confirma
  PAYMENTS ||--o{ PAYMENT_EXCEPTIONS : detecta
  ORDERS ||--o{ SHIPMENTS : prepara
  SHIPMENTS ||--o{ SHIPMENT_EVENTS : transita
  ORDERS ||--o{ ORDER_EVENTS : registra
  ORDERS ||--o{ TRACKING_TOKENS : autoriza
  ORDERS ||--o{ NOTIFICATIONS : encola
  ORDERS ||--o{ RETURN_REQUESTS : recibe
  RETURN_REQUESTS ||--o{ RETURN_EVENTS : registra
  RETURN_REQUESTS ||--|{ RETURN_ITEMS : contiene
  RETURN_ITEMS ||--o{ RETURN_ITEM_RESOLUTIONS : segmenta
  VARIANTS o|--o{ RETURN_ITEMS : solicitada
  VARIANTS o|--o{ RETURN_ITEM_RESOLUTIONS : entregada
  RETURN_REQUESTS o|--o{ ADMIN_NOTIFICATIONS : motiva
  PAYMENT_EXCEPTIONS o|--o{ ADMIN_NOTIFICATIONS : alerta
  ADMIN_NOTIFICATIONS ||--o{ ADMIN_NOTIFICATION_READS : lectura
  ADMIN_MEMBERS ||--o{ ADMIN_NOTIFICATION_READS : registra
  ORDER_ITEMS ||--o{ RETURN_ITEMS : devuelve
  RETURN_ITEMS o|--o{ INVENTORY_MOVEMENTS : repone
  PAYMENTS ||--o{ REFUNDS : devuelve
  RETURN_REQUESTS o|--o{ REFUNDS : vincula
  AUTH_USERS ||--o| ADMIN_MEMBERS : autoriza
  ADMIN_MEMBERS o|--o{ ADMIN_AUDIT_EVENTS : registra
```

Las cardinalidades de detalle 1:N se exigen al finalizar la operación. Una FK por sí sola no impone que el padre tenga hijos. Para reutilizar una cotización entre compras distintas se deberá aprobar una política explícita. El diagrama permite historial de referencias a una misma opción, mientras la transacción protege contra el reuso indebido y la clave idempotente evita duplicar el mismo intento.

## 9. Restricciones e índices propuestos

| Control | Mecanismo y criterio |
|---|---|
| Forma y rangos | `NOT NULL` para invariantes obligatorias y `CHECK` local para rangos, compatibilidad método/snapshots, vigencia ordenada, cantidad, estado y total. `CHECK` puede aceptar NULL, por lo que se complementa con nulabilidad explícita. Operaciones monetarias con cota operativa y multiplicaciones comprobadas. |
| Pertenencia | FK compuestas con claves únicas referenciadas para `(product_id,color_id)`, `(product_id,variant_id)` y `(order_id,child_id)` en devoluciones, asignaciones, aceptación de pago y reembolsos. Verificar también que cupón y versión sean de la misma promoción. Para campos opcionales, exigir con check los componentes necesarios junto con la FK, evitando que una referencia incompleta omita la validación. |
| Identidad y efectos | Únicos de slug, SKU, correo, número, hash, IDs externos y efecto de operación. Guardar IDs de proveedor como texto. Opcionales mediante unicidad solo cuando estén presentes. Prefijo público de pedido definido por negocio más secuencia o mecanismo atómico. Los huecos por rollback son aceptables como propuesta, sujetos a política de numeración. |
| Estados y vigencia | Índice único parcial por pedido para reserva activa. Índices de trabajo por estado y vencimiento, sin predicados dependientes del reloj. La ejecución aplica vigencia con el reloj del servidor. Transiciones permitidas y datos mínimos se comprueban en RPC. |
| Lecturas | Índices de FK del lado referenciante donde se use el join o la política de borrado. Compuestos catálogo publicado/cursor, pedido/fecha, estado/fecha, variante/fecha y colas por siguiente intento. Claves puente con índice inverso. Búsqueda y colación equivalentes a la UX se medirán antes de elegir índices adicionales. |
| Totales entre filas | Subtotal y descuentos de pedido frente a sus líneas, suma de asignaciones, disponibilidad agregada, reservas activas, cupos y reembolsos acumulados se validan bajo locks en una transacción. Prohibir mutación directa de filas relacionadas. Auditoría de reconciliación verifica divergencias después de restauraciones y operaciones excepcionales. |

PostgreSQL distingue los controles de fila de las restricciones referenciales y no crea automáticamente todos los índices del lado que referencia. [Documentación de restricciones de PostgreSQL](https://www.postgresql.org/docs/18/ddl-constraints.html)

## 10. Estrategia de seguridad

| Capa | Responsabilidad propuesta |
|---|---|
| Esquema y permisos | Separar tablas internas de objetos publicados en la API. Denegar por defecto y aplicar permisos mínimos a tablas, columnas, vistas, funciones y buckets. Proyectar solo catálogo publicado, beneficios vigentes publicables, contacto comercial autorizado y disponibilidad derivada según política. No exponer `on_hand`, `reserved`, reglas privadas de cupones ni precios internos. |
| RLS y proyecciones | Probar acceso anónimo, autenticado sin membresía, admin inactivo y roles autorizados. Aplicar RLS por objeto y pertenencia a producto publicado en las rutas de lectura. Una vista `security_invoker` usa permisos y RLS del invocador. Para derivar desde tablas privadas sin conceder lecturas base, usar una proyección materializada controlada o RPC angosta aprobada. Comprobar permisos de objetos subyacentes. |
| RPC y transacciones | Revocar ejecución indiscriminada, comprobar actor/ámbito y fijar `search_path` y nombres calificados si hace falta `SECURITY DEFINER`. Propietario y privilegios mínimos. Operaciones financieras y de stock pasan por RPC con locks, autorización e idempotencia. La membresía activa se consulta desde servidor, nunca desde metadatos editables por el usuario. |
| Edge Functions | Validación de entradas, cuerpo y límites, autorización del invitado por token y respuestas genéricas en lookup. Verificar firma del proveedor conforme a contrato vigente y validar recurso, moneda, importe y cuenta antes de invocar RPC. Secretos solo en servidor. Retorno del navegador no cambia el estado financiero. |
| Tokens, Storage y auditoría | Generar tokens aleatorios de alta entropía, guardar hash de longitud fija, validar propósito/vigencia/revocación en cada acceso, enviar por canal autorizado y evitar logs/referrers. Etiquetas y documentos en bucket privado. Si los borradores deben mantenerse privados, preparar assets en bucket privado y publicar solo copias aprobadas. Las URLs públicas previamente servidas pueden persistir en caché, por lo que archivar una fila no equivale a revocar un archivo. |

Fuentes técnicas para revisar durante la implementación: [RLS en Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [vistas en Supabase](https://supabase.com/docs/guides/database/views) y [privilegios de funciones en Supabase](https://supabase.com/docs/guides/database/functions).

## 11. Compatibilidad TypeScript y transición futura

| Código de F1.4 | Diferencia y adaptación propuesta |
|---|---|
| `CatalogRepository.listPublished` y TanStack Query | Mantener inicialmente la interfaz y el DTO consumido por ficha, Home, catálogo, pack y carrito. Implementar el adaptador Supabase detrás del repositorio y mapear filas/publicaciones a DTO. Añadir búsquedas paginadas y resolución por ID cuando haga falta. Si se pagina, hidratar SKU persistidos independientemente de la página actual para evitar falsos «fuera del catálogo». |
| `CatalogProduct`, `CatalogVariant`, `CatalogColor` y fixtures | IDs son cadenas sintéticas hoy. UUID también se representa como cadena en DTO, con validación en la frontera. Conservar slug y SKU para navegación e importación, evitando usarlos como credencial o FK mutable. Transformar un modelo y varios colores/talles en un producto, colores normalizados y variantes. Mapear URLs, ancho/alto, alt y orden desde recursos publicados. Las fotografías editoriales, colores y existencias de demo carecen de autoridad productiva. |
| `PurchaseSelection` y carrito persistido | La selección incluye `productId` y `variantId`; la API conceptual necesita `variantId` y cantidad. Verificar pertenencia si se recibe el producto o derivarlo desde el SKU en servidor. Migrar o invalidar mediante una versión del almacenamiento local los IDs sintéticos, con aviso. No mapear por color/talle coincidente sin equivalencia aprobada. |
| `CartProvider`, `variantStock` y `CartAmounts` | UI resuelve disponibilidad de muestra y suma importes desde el contexto. Conservar presentación y edición local, obtener precio y disponibilidad autoritativos de `cart-quote` y repetir validación al reservar. Representar cambios de precio/stock y expiración explícitamente. Inventario derivado en catálogo solo como orientación, sin revelar balance privado. |
| `number`, `priceMinor` y `formatArs` | En base, `bigint` en centavos. En frontera, validar enteros seguros y límites antes de convertir a `number`, o transportar decimales como cadenas y usar conversión exacta. Elegir y documentar una representación interoperable para todos los importes, incluso productos por cantidad, totales y descuentos. |
| `CatalogPack`, `calculateCart` y fixtures de oferta | La demo agrupa por ID de regla con precio uniforme. La API futura proyectará una composición explícita producto/cantidad y precio efectivo por SKU. El backend selecciona instancias completas, congela asignaciones y devuelve el detalle para la UI. No usar los grupos de la demo para packs mixtos. |
| `cartLogistics`, `DeliverySelection` y `CheckoutRequest` | Hoy el precio simulado deriva de CP y el ID es `demo-<CP>`. Reemplazar por cotización/opción opacas, vigencia y datos de destino y carrito ligados a la operación. Normalizar nombres `expiresAt` y precisar qué vence. Mantener unión discriminada envío/retiro y asociación de errores por campo. Persistir una clave por intento lógico ante reenvío de la misma solicitud, evitando conservar la PII en almacenamiento local. |

## 12. Decisiones comerciales pendientes

| Pendiente | Cuándo bloquea |
|---|---|
| Prioridad entre promociones o packs superpuestos, elección de unidades con precios efectivos distintos, orden de acumulación, topes y liberación de cupos. | F4.1 antes de activar los escenarios afectados. F2.1 modela versiones y composición sin asignar esas políticas. |
| Imputación de devoluciones entre unidades idénticas con netos diferentes y cambios entre variantes de distinto precio. Condiciones comerciales y legales de posventa y gastos logísticos. | F6.2/F7.3 y antes de habilitar producción. F5.1 conserva unidades y netos históricos para resolver luego. |
| Vigencia de preferencias, medios de acreditación diferida, conciliación y reembolso de cobros duplicados. | F5.2 antes de habilitar cada medio y su tratamiento financiero. La reserva inicial de 30 minutos y la recuperación de inventario apta ya están aprobadas. |
| Vigencia de cotizaciones, origen, despacho, embalaje, tarifas de respaldo y capacidades reales de Correo Argentino. | F4.2 para contratos internos y F6.1 antes de integración real. La tarifa de demostración queda separada. |
| Retención y anonimización, numeración comercial y requisitos fiscales. | Antes de persistir PII productiva o emitir pedidos reales en F5 y antes de lanzamiento. |
| Nombre, fotografías, colores, talles, stock comercial y proveedor email. | Antes de publicar datos reales y habilitar el servicio correspondiente. F2.1.3 usa datos sintéticos. |

Las decisiones comerciales pendientes de esta tabla no bloquean el bloque inicial con datos sintéticos. Antes de F2.1.2 se requiere aprobación definitiva del modelo, aceptación de la lista inicial, política técnica de tipos y normalización de claves, y disponibilidad del entorno local. Si el catálogo inicial cambia para incluir un producto sin talle, acordar la representación antes de publicar ese SKU.

## 13. Propuesta concreta para F2.1.2

**Alcance** — Inicializar el entorno local y migrar únicamente las **16 entidades iniciales** enumeradas en [05-database-model.md](05-database-model.md#bloque-inicial-f21--16-entidades). Sin seeds de dominio ni pruebas de concurrencia de compra en F2.1.2. F2.1.3 incorpora fixtures sintéticos y automatiza pruebas SQL del bloque inicial. Se preserva el cliente simulado. Auth admin, buckets y proyecciones de acceso habilitadas corresponden a F2.2. Reservas, clientes, pedidos, cotizaciones, pagos, logística, posventa y notificaciones se difieren.

| Orden propuesto | Lote de migraciones y dependencia |
|---|---|
| 1 | Esquemas, permisos iniciales y convenciones para UUID, moneda, estados, timestamps y claves normalizadas. Verificar las versiones de CLI y PostgreSQL objetivo. |
| 2 | Categorías, colecciones, recursos, guías y medidas. Luego productos y pertenencia a colecciones, colores, variantes y asociaciones de fotos, con FK compuestas donde se necesita pertenencia. |
| 3 | Inventario, movimientos y configuración comercial. Aplicar checks, índices de consulta y default de 30 minutos. Reservado en cero en esta etapa. Sin FK hacia pedidos o reservas inexistentes. |
| 4 | Promociones, versiones y componentes. Asegurar identidad por versión/producto y tipo de pack. Imponer controles de publicación e inmutabilidad al habilitar operaciones en la fase de negocio. Mantener cerrado el acceso directo desde su creación. |
| Incremental | F2.2 agrega membresías, auditoría y acceso controlado. F4.1 agrega ámbitos/cupones. F4.2 incorpora cabecera de pedido, cliente, cotización y reservas. F5 agrega snapshots, asignaciones, preferencias y cobros. F6/F7 agregan logística, tokens, notificaciones y posventa. Añadir columnas de referencia, validar relaciones al migrar los datos y crear FK e índices cuando existan ambos extremos. |

**Herramientas y Windows** — Confirmar PowerShell, Git, Node/npm compatibles con el proyecto, virtualización activa, una edición/build de Windows soportada, WSL 2 actualizado si es el backend elegido, Docker Desktop ejecutando contenedores Linux, memoria y disco suficientes, Docker Engine accesible y puertos locales libres. El CLI por npm requiere Node 20 o superior, además de las restricciones más estrictas del repositorio. Elegir una versión estable fijada del CLI dentro del mecanismo aprobado para reproducibilidad. Verificar acceso al registro de imágenes y revisar permisos o proxy corporativo antes de descargar. [Instalación de Docker Desktop para Windows](https://docs.docker.com/desktop/setup/install/windows-install/) · [Inicio rápido oficial de Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)

**Secuencia prevista, pendiente de autorización** — Registrar versiones y revisar Docker y WSL. Inicializar configuración local versionable, iniciar el stack, comprobar salud y conexión local, aplicar migraciones ordenadas y repetir un reset local de una base de prueba desechable. Separar secretos y artefactos en archivos ignorados. Evitar vincular el proyecto con un remoto y verificar el contexto antes del reset. [Flujo local de Supabase](https://supabase.com/docs/guides/local-development/cli-workflows)

**Seguridad inicial** — Cerrar tablas por defecto con esquemas no expuestos, grants mínimos y RLS en cualquier superficie expuesta. Verificar denegación anónima y autenticada sin membresía sobre tablas sensibles, ausencia de RPC privilegiadas ejecutables públicamente y ausencia de secretos en archivos versionados. Mantener deshabilitada la escritura productiva de inventario y promociones hasta las RPC de su fase.

**Aceptación de F2.1.2** — Arranque local reproducible, dos reconstrucciones limpias con el mismo esquema, exactamente las 16 entidades propias, claves e índices esperados, y smoke checks de SKU único, FK de pertenencia, cantidades positivas, fallback de precio con override cero incluido, balance acotado, composición única y permisos cerrados. Los casos de seeds y suite SQL quedan para F2.1.3. Los bloqueos posibles son aprobación pendiente, incompatibilidad de versiones, virtualización/WSL deshabilitados, Docker inaccesible, puertos ocupados, límites de red o disco y normalización de claves sin acordar. La auditoría no verificó estas precondiciones ni ejecutó el entorno.

## 14. Estrategia de pruebas SQL

| Grupo | Casos propuestos |
|---|---|
| Esquema y referencias | Reset limpio y seed repetible. Rechazar SKU/slug duplicados, color o foto de otro producto, FK de otro pedido, estados inválidos, precios negativos, cantidades fraccionarias o fuera de rango y snapshots incompatibles con entrega. Verificar datos históricos tras archivar. |
| Stock y concurrencia | Dos conexiones sincronizadas compiten por la última unidad. Probar reserva múltiple atómica, ajuste vs reserva, expiración vs aprobación, liberación repetida, consumo único y rollback ante error intermedio. Comprobar balance y movimientos exactamente al confirmar. AC-04/08/09/13. |
| Promociones | Pack Essential para 3, 4 y 6 remeras, variantes libres del mismo producto, los cinco casos del pack hipotético Urban, composición inválida o duplicada y prohibición de elevar precio. Verificar reparto exacto y líneas mixtas. Probar ámbitos convencionales, cupos y combinaciones pendientes cuando corresponda. AC-01/02/03/19/22. |
| Checkout y entrega | Manipulación de precio, opción ajena o vencida, cambio de cantidad/destino, retiro sin domicilio y envío cero en retiro. Repetición con misma clave y huella, conflicto con otra huella y simulación de caída después de confirmar la transacción. AC-05/06/07/17. |
| Pagos y posventa | Repetición del mismo evento o dos eventos distintos para el mismo cobro, recuperación tardía apta y no apta, doble cobro y reconocimiento único. Solicitudes concurrentes, primera apertura idempotente, lectura independiente, condiciones por cantidad, resolución sin efectos externos y declaración separada del reembolso verificado. AC-08/09/10/15/18/21/22. |
| RLS, privacidad y restauración | Matriz anon/admin/inactivo/servicio mediante roles y ámbitos equivalentes a la API. Pruebas directas de tabla, vista, RPC, permisos de función y Storage. Token expirado/revocado y lookup no enumerable también en Edge. Restaurar y contrastar balances, snapshots y auditoría. AC-11/12/14. |

Las pruebas de restricciones y RLS podrán ejecutarse como SQL aislado con datos sintéticos y rollback. Para cantidades fraccionarias, probar la frontera antes de convertir a entero, incluido el caso de coerción numérica. Las carreras requieren conexiones independientes y barreras controladas, con aserciones del estado final. Las firmas, permisos de Storage y respuestas HTTP requieren pruebas complementarias de integración. La aceptación de F2.1.1 consiste en revisar y aprobar esta propuesta antes de comenzar F2.1.2.
