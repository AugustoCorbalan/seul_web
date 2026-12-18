# Contratos de API y Edge Functions

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Catálogo público local · F2.2.3 B

Los cuatro RPC se consumen por `/rest/v1/rpc/<nombre>` en `api`. Admiten GET de lectura y POST con un objeto JSON de argumentos. Roles `anon` y `authenticated` tienen EXECUTE individual. Los argumentos inválidos de dominio devuelven `22023` (HTTP 400), y PostgREST rechaza tipos incompatibles según su contrato. Los resultados públicos usan ARS y centavos enteros.

| RPC | Argumentos | Respuesta |
|---|---|---|
| `list_products` | `page int=1`, `page_size int=20`, `q text?`, `colors text[]= []`, `sizes text[]= []`, `category text?`, `collection text?`, `sort text='default'` | `{items,total,page,pageSize}`, una tarjeta por combinación producto-color. Cada tarjeta contiene `slug,name,featured,category,color,sizes,priceMinor,currency,image`. |
| `get_product` | `slug text` | `null` si el slug válido no existe o no es visible. La ficha incluye `slug,name,description,details,featured,currency,priceMinor,comparePriceMinor,category,collections,variants,photos,sizeGuide`. |
| `list_categories` | `page int=1`, `page_size int=20` | `{items,total,page,pageSize}`. Cada elemento tiene `slug,name`. |
| `list_collections` | `page int=1`, `page_size int=20` | Mismo envelope que categorías. |

Las páginas admiten 1–1000 y 1–50 tarjetas o términos de taxonomía por página. Cada filtro de color y talle acepta hasta 20 valores. Los filtros son OR dentro de cada lista y AND entre listas. Color y talle deben coincidir en una misma variante activa. El precio de tarjeta es el menor precio efectivo de las variantes activas que coinciden. `sizes` contiene hasta 50 talles activos del color, incluso cuando se filtra por talle. La búsqueda admite hasta 100 caracteres. Se divide por espacios, ignora mayúsculas y los acentos comunes en español, y exige todos los términos como subcadenas literales del nombre de producto y color. Una consulta vacía o compuesta solo de espacios equivale a omitirla. Los caracteres especiales son literales. Los slugs de filtro válidos sin coincidencias producen `items: []` y `total: 0`. Una página posterior al final conserva el recuento global.

Los slugs admiten hasta 100 caracteres ASCII en minúsculas, con grupos alfanuméricos separados por guiones. Los talles admiten hasta 24 caracteres en mayúsculas según el formato del catálogo. `default` ordena por destacado, publicación más reciente, identificador de producto, posición del color e identificador del color. `az` y `za` anteponen el nombre de color normalizado y mantienen esos desempates. Las taxonomías se ordenan por slug. Se muestran los productos publicados cuya fecha de publicación ya llegó, con categoría activa y al menos una variante activa. Los productos ocultos y las taxonomías inactivas o sin productos visibles se excluyen también de recuentos y relaciones.

`category` y cada colección contienen `slug,name`. `color` contiene `slug,name,hex` con `hex` nullable. `details`, `comparePriceMinor`, la imagen de tarjeta y `sizeGuide` admiten `null`. El precio de ficha es el precio base. Cada variante contiene `id,size,color,priceMinor,availability`. El precio efectivo usa la sobrescritura si existe, incluido cero. La disponibilidad usa el balance neto y el umbral público independiente. Sus valores son `out_of_stock`, `low_stock` y `available`. Un balance faltante se trata como agotado. Una configuración pública de cero desactiva `low_stock`. La ficha limita colecciones a 50, variantes a 200, fotos a 100 y medidas a 200.

Cada foto contiene `reference,width,height,renditions,alt,label,caption,role,sortOrder,colorSlug,variantId`. `label`, `caption`, `colorSlug` y `variantId` admiten `null`. Se valida el ámbito de la asociación y, para color o variante, la actividad comercial. La guía se publica completa solo si está vinculada a la ficha y su imagen es comercialmente visible en ese contexto. Contiene `name,image,measurements`. La imagen tiene `reference,width,height,renditions,alt`; cada medida tiene `size,name,unit,value`. El orden usa las posiciones comerciales y un desempate por talla y nombre.

Ejemplo de POST a `/rest/v1/rpc/list_products` con `{"q":"azul","sizes":["M"],"page_size":1}`. La respuesta incluye el color `azul-marino`. Un POST a `/rest/v1/rpc/get_product` con `{"slug":"remera-essential"}` devuelve variantes, galería y guía autorizada en la misma respuesta. Las fotos mantienen `colorSlug` y `variantId` para seleccionar la galería del color o variante activos.

Las fotos, las imágenes de tarjeta y la imagen de guía comparten el DTO `{reference,width,height,renditions}`, además de los atributos del contexto como `alt`. En Cloudinary, `reference` es la URL pública de la menor resolución. `renditions` contiene objetos `{url,width}` ordenados por ancho efectivo y sin duplicados. El ancho y alto base expresan la relación de aspecto verificada. El cliente puede construir `srcset` con los anchos y definir `sizes` según su layout. El backend construye las URLs con copia, versión y extensión verificadas y solo las cadenas `t_seul_w400/q_auto/f_auto`, `t_seul_w800/q_auto/f_auto` y `t_seul_w1600/q_auto/f_auto`.

La compatibilidad local con `repo-demo` requiere habilitar explícitamente `store_settings.catalog_demo_media_enabled` desde el entorno de prueba de confianza. Por defecto está desactivada. Al habilitarla, las seis referencias de demo mantienen la validación exacta de identidad y contexto, con `renditions: []`. Una copia Cloudinary ausente o fuera de estado nunca se sustituye por un asset de demo.

El cliente de F2.2.5 envía página, búsqueda, orden y filtros completos a `list_products`. Muestra el total del servidor por tarjeta de producto y color. Como el contrato no ofrece facetas de color y talle, esos filtros se ingresan explícitamente y la interfaz evita derivarlos de una página parcial. Categorías y colecciones se consultan por separado. `/size-guide` permite elegir un producto publicado y lleva a la sección de guía de su ficha cuando el DTO la incluye. No hay una guía global en la API.

Los candidatos comerciales se validan por cuenta, copia y versión antes de producir `srcset`. La UI usa las URLs del DTO y el ancho efectivo de cada candidato. Las seis referencias `demo:` solo se reconocen si tanto el origen de la aplicación como Supabase son loopback y el backend ya las entregó con el opt-in local. Una imagen ausente, incompatible o fallida conserva su espacio y muestra un estado explícito.

## API administrativa local · F2.2.3 C

`POST /functions/v1/admin` recibe JSON de hasta 4096 bytes y un Bearer JWT de usuario. Edge limita a cinco segundos la lectura del cuerpo que recibe y valida sus argumentos antes de consultar GoTrue. Se aceptan solo los campos de la fila elegida. `targetId`, `requestId` e `intentId` son UUID. `role` admite `owner`, `admin` u `operator`. Las páginas van de 1 a 1000 y `pageSize` de 1 a 50. `OPTIONS` habilita el preflight para orígenes configurados. Las respuestas de la función llevan `Cache-Control: no-store`.

| `action` | Argumentos además de `action` | Autorización | Respuesta y efectos |
|---|---|---|---|
| `self` | — | Sesión del sujeto | `{state}` con `none`, `invited`, `inactive`, `revoked`, `mfa_required` o `recover_mfa`. Una sesión plenamente autorizada recibe además `id,role,permissions` con `state:"active"`. |
| `members` | `page,pageSize` | Owner, sesión vigente y `aal2` | `{items,page,pageSize}` con `id,role,status,mfaStatus,invitationEmail,createdAt,activatedAt`, orden descendente por creación e ID. |
| `audit` | `page,pageSize` | Owner, sesión vigente y `aal2` | `{items,page,pageSize}` con `id,actorId,origin,action,resourceType,resourceId,requestId,occurredAt,changes`, orden descendente por fecha e ID. |
| `invite` | `requestId,email,role` | Owner con TOTP reciente | Registra la intención usando `requestId` como ID, aprovisiona o reconcilia Auth, vincula, emite prueba y entrega el mensaje. Devuelve `{invitationId,delivered:true}`. |
| `resend` | `targetId` | Owner con TOTP reciente | Rota el comprobante antes de entregar. Mismo DTO que `invite`. |
| `cancel_invitation` | `targetId,requestId` | Owner con TOTP reciente | Confirma la cancelación antes de reconciliar la limpieza en otra transacción. Devuelve `{accepted:true}`. |
| `accept_invitation` | `targetId,requestId,proof` | Destinatario vinculado con email confirmado, TOTP y `aal2` | Consume el comprobante hexadecimal de 32 bytes y activa en la misma transacción. Devuelve `{changed}`. |
| `change_role` | `targetId,requestId,role` | Owner con TOTP reciente | Cambio de rol sujeto a invariantes de membresía y último owner. Devuelve `{accepted:true}`. |
| `deactivate`, `reactivate` | `targetId,requestId` | Owner con TOTP reciente | Transición de membresía, corte de sesiones y auditoría. Devuelven `{accepted:true}`. |
| `start_recovery` | `targetId,requestId` | Otro owner con TOTP reciente | Registra recuperación, revoca sesiones y reconcilia los factores anteriores mediante GoTrue. Devuelve `{accepted:true}`. |
| `complete_recovery` | `requestId` de la autorización `start_recovery` vigente | Sujeto en recuperación con nueva sesión, nuevo TOTP y `aal2` | Confirma la finalización. Devuelve `{changed}`. |

La ventana para acciones sensibles es de 600 segundos inclusive. Los avisos se entregan fuera de la transacción, pueden repetirse o llegar fuera de orden y solo el comprobante vigente se puede consumir. Para reintentar una mutación tras un error transitorio, reutilizar su `requestId`. La actividad de dominio y su auditoría se mantienen en PostgreSQL. Cada retorno de consulta contiene campos enumerados. Las acciones especiales de `self` informan el próximo flujo sin datos de otros integrantes.

La función responde con `{error:{code}}` para argumentos inválidos (400), credenciales inválidas (401), operaciones u orígenes denegados (403), objetivo inexistente autorizado (404), método (405), plazo de lectura vencido (408), conflictos (409), tamaño excedido (413), formato no JSON (415) o dependencia indisponible (503). El gateway puede rechazar antes de llegar a la función. La ventana TOTP, los efectos de revocación y la protección de concurrencia se verifican en PostgreSQL. La autenticidad criptográfica se verifica previamente con GoTrue.

En el frontend local, Equipo consume `members`, `invite`, `resend`, `cancel_invitation` y `start_recovery`. El sujeto consume `accept_invitation` o `complete_recovery` desde sus flujos limitados. Un rechazo 403 no prueba que solo falte recencia. La interfaz pide verificar TOTP y volver a iniciar explícitamente la operación sensible. No reenvía automáticamente la solicitud después del desafío. El comprobante de invitación se conserva temporalmente en la pestaña para completar el paso de contraseña y MFA. Solo Edge puede verificar el destinatario y consumirlo.

## Contratos previstos


Contratos propuestos, no endpoints desplegados. JSON UTF-8, importes en centavos, UUID internos, fechas ISO 8601. Para administración, Bearer JWT, membresía vigente, rol y MFA; las operaciones sensibles requieren prueba reforzada. Tokens específicos para invitados cuando se habilite seguimiento. Validar DTO con Zod donde corresponda. Respuesta de error: `{code, message, fieldErrors?, requestId}`. Códigos: 400 datos inválidos, 401 sin autenticación, 403 no autorizado, 404 recurso no disponible, 409 conflicto, 429 límite, 503 proveedor temporalmente indisponible.

| Función / método | Entrada | Salida / responsabilidad |
|---|---|---|
| GET catalog | categoría, color, talle, orden, cursor | productos publicados y variantes comprables, paginación |
| GET product | slug | ficha, imágenes y variantes, precios vigentes |
| POST cart-quote | items[{variantId,quantity}], coupon?, delivery? | Precios efectivos autoritativos, subtotal, packs completos, asignaciones de descuento, disponibilidad y total. quoteId/expiresAt si se referencia la cotización |
| POST shipping-quote | items, destination{postalCode,province,city}, method | quoteId, options[{id,amountMinor,eta?}], expiresAt; no confiar en peso cliente |
| POST create-checkout | items, coupon?, contact, delivery, shippingQuoteId? y opción elegida para envío, idempotencyKey | orderNumber, reserva y vencimiento propios, preferencia y expiración si ya están disponibles; operación idempotente |
| POST payment-webhook | notificación proveedor y headers | Verifica el cobro y procesa efectos por evento y reconocimiento comercial. Recupera inventario atómicamente cuando corresponde, o registra excepción |
| POST retry-payment | orderToken, idempotencyKey | nueva preferencia solo si pedido elegible y stock válido |
| POST order-lookup | orderNumber, email | 202 genérico; email seguro si coincide |
| GET order-status | token de seguimiento válido | Datos mínimos del pedido, estados, líneas, totales, tracking y estado público de solicitudes del pedido |
| POST return-request | token de seguimiento válido, type, reason, comment?, items[{orderItemId,quantity,replacementVariantId?}], idempotencyKey | Número, identificador y estado new. Valida pertenencia y cantidades en transacción y genera una sola notificación administrativa |
| POST admin-product-save | product, variants con priceOverrideMinor opcional, imageRefs por ámbito | id, versión; valida SKU, estado, precios y combinaciones |
| POST admin-stock-move | variantId, type, quantity, reason, idempotencyKey | stockAnterior, stockResultante, movementId |
| POST admin-order-transition | orderId, targetStatus, note, tracking? | estado e historial; valida transición |
| POST admin-shipment-create | orderId, serviceId, idempotencyKey | shipmentId, tracking?, label? |
| POST admin-promotion-save | regla versionada, configuración de acumulación, vigencia, composición para pack o ámbitos para descuento convencional | Validación estructural, cantidades obligatorias y versión inmutable tras su uso |
| GET admin-notifications | cursor y filtros | Notificaciones internas y lectura del administrador actual |
| POST admin-notification-read | notificationId | Registra lectura idempotente para ese admin, sin modificar el estado comercial |
| POST admin-return-open | requestId | Primera apertura pasa a pending de forma atómica. Devuelve detalle autorizado, contacto histórico y valores de compra |
| POST admin-return-resolve | requestId, outcome, resolutionComment, recepción/reemplazo por línea y cantidad?, declaración monetaria?, idempotencyKey | Guarda resultado, fecha, admin y estado resolved. La operación se limita a la solicitud y su historial |
| POST admin-settings-save | cambios permitidos | configuración actualizada |
| Scheduled expire-reservations | ejecución interna | libera reservas vencidas sin doble liberación |
| Scheduled reconcile-payments | ejecución interna | consulta eventos pendientes y corrige inconsistencias |
| Scheduled notification-worker | ejecución interna | procesa cola y reintentos |

Ejemplo: `POST create-checkout` (ARS en centavos, IDs ilustrativos):
```json
{
  "items": [{"variantId":"<uuid>","quantity":3}],
  "contact":{"firstName":"Ana","lastName":"Pérez","email":"ana@example.com","phone":"<teléfono>"},
  "delivery":{"method":"pickup"},
  "idempotencyKey":"<uuid>"
}
```
Respuesta ilustrativa: `{ "orderNumber":"SEUL-000125", "preferenceId":"<id>", "redirectUrl":"<url proveedor>", "expiresAt":"<ISO 8601>" }`.

`expiresAt` de la preferencia, `reservationExpiresAt` y `expiresAt` de cotización son instantes distintos. El esquema final de respuesta documentará si la preferencia aún está en preparación. La referencia de envío se valida junto con la opción, titular, destino y huella del carrito. Usar la misma clave y huella para recuperar una operación; rechazar la reutilización con otro contenido. El alta de pedido y reserva ocurre en transacción; la llamada al proveedor ocurre después, con conciliación ante incertidumbre. La vigencia de preferencia y la semántica de identificadores externos se verifican en F5.2.

Para posventa, el detalle admin proporciona los datos mínimos para construir el enlace Gmail con destinatario del snapshot, asunto y parámetros codificados. Las conversaciones y la gestión del reembolso quedan fuera de la aplicación inicial. Un eventual contrato independiente de conciliación incorporará operaciones reales verificadas en `refunds`.

No enviar importes de cliente como autoridad. Para respuestas de seguimiento usar `Cache-Control: no-store`. Para admin, paginación y filtros server-side; no descargar toda la base. Definir especificación OpenAPI y pruebas de contrato al implementar.

## Superficies previstas para F2.2

El [plan técnico](14-f2.2-technical-plan.md#api-permisos-y-frontera-edge) define autorización, scopes y roles. Los contratos del resto de este documento permanecen asociados a sus fases.

El Paso B utiliza [firmas SQL internas](14-f2.2-technical-plan.md#paso-b--ciclo-de-vida-interno) bajo control de infraestructura. Las futuras solicitudes HTTP deberán derivar el actor de la sesión verificada. Confirmar el correo o iniciar sesión en Auth no sustituye la prueba de un solo uso de la invitación. La solicitud de aceptación presentará la prueba correspondiente y el backend remitirá a SQL solamente su hash. La autorización administrativa efectiva requiere además la validación del Paso C.

El ejecutor del Paso C toma una credencial de usuario y despacha operaciones permitidas a SQL privado. El cuerpo puede indicar el objetivo y la correlación. El sujeto, la sesión y la evidencia de TOTP provienen del JWT validado por GoTrue. La emergencia MFA es un procedimiento de infraestructura y queda fuera de cualquier contrato HTTP.

| Contrato previsto | Entrada y salida mínima | Control |
| --- | --- | --- |
| Catálogo en `api` | Slug, filtros permitidos y cursor. DTO publicado con precio, medios, guía y disponibilidad cualitativa. | Lectura explícita, sin tablas crudas. |
| Sesión y membresía | JWT de usuario. Devuelve estado de incorporación, MFA y acceso permitido. | Respuesta mínima y sin persistencia de caché privada. |
| Invitación y equipo | Acción, destinatario/miembro, rol y clave idempotente. Devuelve ID de operación y estado. | Owner, MFA y prueba reforzada cuando corresponda. Sin enlaces ni tokens en la respuesta administrativa. |
| Reautenticación | Desafío para acción y destino. Devuelve comprobante acotado o error. | Usuario y sesión; el reloj y el propósito se verifican en backend. |
| Intención y confirmación multimedia | Edge `authorize_media_upload(requestId)` y `confirm_media_upload(intentId)`. La confirmación devuelve ID y estado. | Owner/admin, MFA y verificación independiente del archivo. La firma se limita al intento autorizado y la emisión real sigue deshabilitada fuera de pruebas. |
| Publicación multimedia | Edge `publish_media(intentId)` devuelve ID y estado. | Owner/admin con MFA. La copia se verifica antes de publicar. |
| Consulta multimedia | Edge `media_status(intentId)` y `list_media(page,pageSize)`. Listado `{page,pageSize,total,items}`. Cada item contiene `id,state,createdAt,delivery`. | Owner, admin y operator con MFA. Owner/admin reciben además `source` con dimensiones y formato del original ya verificado y `intentExpiresAt` para cargas pendientes. Operator recibe solo el DTO de consulta. |
| Desasociación y borrado multimedia | Recurso, operación y clave idempotente. Devuelve estado sin exponer secretos del proveedor. | Limpieza por referencias. Borrado manual definitivo solo owner reforzado. |

`list_media` ordena por creación más reciente y desempata por ID. `delete_media(intentId)` devuelve 200 si el borrado está completo o 202 con `delete_pending` si quedan obligaciones. Las consultas devuelven 404 para un ID ausente. Las operaciones rechazan falta de autorización con 403 y devuelven conflicto para estados incompatibles. Un fallo transitorio del proveedor conserva la obligación para reintento. Los DTO de consulta excluyen las URLs de originales, los Asset IDs, las firmas y el estado interno del worker.

## Adaptador local de F1.4.4

`CheckoutRequest` usa `items: PurchaseSelection[]`, `contact`, `delivery` e `idempotencyKey`. Cada selección incluye `productId`, `variantId` y `quantity`. La variante de envío incluye domicilio y un `shippingQuoteId` de muestra basado en el código postal normalizado. La variante de retiro contiene solamente `delivery.method`. El contrato local omite importes, credenciales y datos de pago. La operación devuelve `{ simulated: true }` en memoria. Cuando se implemente el endpoint, el servidor emitirá la cotización real, recalculará importes y validará el inventario con reservas transaccionales.

### CAPTCHA de Auth en el frontend

En los entornos que habilitan Turnstile, las solicitudes de contraseña y recuperación incluyen `captchaToken` mediante Supabase JS. GoTrue realiza la validación. La interfaz permite un nuevo desafío tras un rechazo o HTTP 429. La solicitud de recuperación mantiene la respuesta neutral para condiciones que puedan revelar la existencia de una cuenta. Los contratos de Edge, PostgREST y multimedia conservan sus fronteras de autorización.
