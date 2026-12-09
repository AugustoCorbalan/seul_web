# Contratos de API y Edge Functions

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

Contratos propuestos, no endpoints desplegados. JSON UTF-8, importes en centavos, UUID internos, fechas ISO 8601. Autorización Bearer JWT solo para admin; tokens de seguimiento específicos para invitados. Validar esquemas Zod en servidor. Respuesta de error: `{code, message, fieldErrors?, requestId}`. Códigos: 400 datos inválidos, 401 sin autenticación, 403 no autorizado, 404 recurso no disponible, 409 conflicto de stock/precio, 429 límite, 503 proveedor temporalmente indisponible.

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

## Adaptador local de F1.4.4

`CheckoutRequest` usa `items: PurchaseSelection[]`, `contact`, `delivery` e `idempotencyKey`. Cada selección incluye `productId`, `variantId` y `quantity`. La variante de envío incluye domicilio y un `shippingQuoteId` de muestra basado en el código postal normalizado. La variante de retiro contiene solamente `delivery.method`. El contrato local omite importes, credenciales y datos de pago. La operación devuelve `{ simulated: true }` en memoria. Cuando se implemente el endpoint, el servidor emitirá la cotización real, recalculará importes y validará el inventario con reservas transaccionales.
