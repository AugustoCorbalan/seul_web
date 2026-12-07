# Contratos de API y Edge Functions

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

Contratos propuestos, no endpoints desplegados. JSON UTF-8, importes en centavos, UUID internos, fechas ISO 8601. Autorización Bearer JWT solo para admin; tokens de seguimiento específicos para invitados. Validar esquemas Zod en servidor. Respuesta de error: `{code, message, fieldErrors?, requestId}`. Códigos: 400 datos inválidos, 401 sin autenticación, 403 no autorizado, 404 recurso no disponible, 409 conflicto de stock/precio, 429 límite, 503 proveedor temporalmente indisponible.

| Función / método | Entrada | Salida / responsabilidad |
|---|---|---|
| GET catalog | categoría, color, talle, orden, cursor | productos publicados y variantes comprables, paginación |
| GET product | slug | ficha, imágenes y variantes, precios vigentes |
| POST cart-quote | items[{variantId,quantity}], coupon?, delivery? | subtotal, descuentos, disponibilidad, total, quoteId/expiry |
| POST shipping-quote | items, destination{postalCode,province,city}, method | quoteId, options[{id,amountMinor,eta?}], expiresAt; no confiar en peso cliente |
| POST create-checkout | items, coupon?, contact, delivery, shippingQuoteId?, idempotencyKey | orderNumber, preferenceId, redirectUrl, expiration; crea reserva y pedido |
| POST payment-webhook | notificación proveedor y headers | valida firma, consulta pago, registra evento idempotente |
| POST retry-payment | orderToken, idempotencyKey | nueva preferencia solo si pedido elegible y stock válido |
| POST order-lookup | orderNumber, email | 202 genérico; email seguro si coincide |
| GET order-status | token de seguimiento | datos mínimos del pedido, estados, items, totales, tracking |
| POST return-request | token o verificación de pedido, type, reason, items | requestId, estado; valida cantidades y pedido |
| POST admin-product-save | product, variants, imageRefs | id, versión; valida SKU, estado, combinaciones |
| POST admin-stock-move | variantId, type, quantity, reason, idempotencyKey | stockAnterior, stockResultante, movementId |
| POST admin-order-transition | orderId, targetStatus, note, tracking? | estado e historial; valida transición |
| POST admin-shipment-create | orderId, serviceId, idempotencyKey | shipmentId, tracking?, label? |
| POST admin-promotion-save | regla, elegibilidad y vigencia | promoción validada |
| POST admin-return-transition | requestId, targetStatus, note | solicitud actualizada |
| POST admin-refund | paymentId, amountMinor, returnId?, idempotencyKey | refundId, status verificado |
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

No enviar importes de cliente como autoridad. Para respuestas de seguimiento usar `Cache-Control: no-store`. Para admin, paginación y filtros server-side; no descargar toda la base. Definir especificación OpenAPI y pruebas de contrato al implementar.

## Adaptador local de F1.4.4

`CheckoutRequest` usa `items: PurchaseSelection[]`, `contact`, `delivery` e `idempotencyKey`. Cada selección incluye `productId`, `variantId` y `quantity`. La variante de envío incluye domicilio y un `shippingQuoteId` de muestra basado en el código postal normalizado. La variante de retiro contiene solamente `delivery.method`. El contrato local omite importes, credenciales y datos de pago. La operación devuelve `{ simulated: true }` en memoria. Cuando se implemente el endpoint, el servidor emitirá la cotización real, recalculará importes y validará el inventario con reservas transaccionales.
