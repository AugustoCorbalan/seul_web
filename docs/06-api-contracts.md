# Contratos de API y Edge Functions

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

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
| Intención y confirmación multimedia | Solicitud por imagen y, al confirmar, ID de intención con referencia del proveedor. Devuelve estado e ID interno. | Owner/admin, MFA y verificación independiente del archivo. La firma y su respuesta se limitan al intento autorizado. |
| Desasociación y borrado multimedia | Recurso, operación y clave idempotente. Devuelve estado sin exponer secretos del proveedor. | Limpieza por referencias. Borrado manual definitivo solo owner reforzado. |

## Adaptador local de F1.4.4

`CheckoutRequest` usa `items: PurchaseSelection[]`, `contact`, `delivery` e `idempotencyKey`. Cada selección incluye `productId`, `variantId` y `quantity`. La variante de envío incluye domicilio y un `shippingQuoteId` de muestra basado en el código postal normalizado. La variante de retiro contiene solamente `delivery.method`. El contrato local omite importes, credenciales y datos de pago. La operación devuelve `{ simulated: true }` en memoria. Cuando se implemente el endpoint, el servidor emitirá la cotización real, recalculará importes y validará el inventario con reservas transaccionales.
