# Reglas de negocio

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Precio y promociones
BR-01: precio base $25.000. Pack de tres elegibles $60.000 (ahorro $15.000; 20%). Propuesta aceptada en prototipo: combinar variantes libremente, repetir pack por grupos completos y aplicar automáticamente. Para n remeras al precio inicial: total = floor(n/3) × 60000 + (n mod 3) × 25000. Ej.: 1 = 25000; 2 = 50000; 3 = 60000; 4 = 85000; 5 = 110000; 6 = 120000. El envío se suma aparte.

BR-02: promociones futuras parametrizables, no específicas de transferencias. Propuesta: no acumulables por defecto; seleccionar combinación válida de mayor beneficio, con desempate determinista. Definir explícitamente cómo repartir packs de precios distintos y redondear descuentos antes de implementar; no permitir total negativo. Distribuir descuentos entre líneas de forma reproducible y conservar snapshots para devoluciones. Límite de usos y reservas de cupón se controlan transaccionalmente.

## Stock
BR-03: disponible = on_hand − reserved. Stock por SKU; no aceptar cantidades fraccionarias ni negativas. Bloquear filas en orden estable dentro de una transacción; comprobar y reservar en conjunto. Reserva provisional sugerida: 15 minutos, pendiente de alinear con vigencia de pago. Al aprobar pago, consumir reserva y descontar stock una vez. Al cancelar/expirar, liberar una vez. Si llega pago tardío sin stock, no prometer entrega: reconciliar, alertar admin y resolver/reembolsar según política. Inventario de devoluciones solo tras recepción y evaluación física.

## Estados independientes
| Dominio | Estados propuestos |
|---|---|
| Pago | pending, approved, rejected, partially_refunded, refunded; conservar estado bruto proveedor |
| Pedido | pending, confirmed, preparing, shipped, ready_for_pickup, delivered, cancelled |
| Envío | pending, created, dispatched, in_transit, delivered, exception, returned |
| Reserva | active, consumed, released, expired |
| Posventa | requested, reviewing, approved, rejected, processing, resolved |

BR-04: pago aprobado habilita confirmación. confirmed → preparing → shipped → delivered para envío; confirmed → preparing → ready_for_pickup → delivered para retiro (mostrar “Retirado”). Cancelación excepcional registrada con motivo; no confundir cancelación y reembolso. No avanzar entrega sin pago aprobado salvo política futura explícita. No permitir edición manual del estado financiero como en el demo: reconciliar contra proveedor. Registrar cambios y actor.

BR-05: un pedido puede tener múltiples intentos de pago; reconciliar importes y moneda, no duplicar consumo de stock. Si se detecta doble cobro, marcar excepción y gestionar devolución. Reintentar pago solo con pedido elegible y cotización/reserva revalidada.

BR-06: cliente por email normalizado; conservar contacto/dirección en pedido; cambios posteriores no alteran historial. Retiro gratuito; domicilio requiere cotización válida. No publicar envío gratis no aprobado.

BR-07: devolución vinculada a líneas y cantidades, no superar lo comprado menos devoluciones previas. Rechazo requiere justificación. Reembolsos según importe efectivamente pagado y reglas legales/comerciales; pendiente definir tratamiento de promociones y gastos de envío. No marcar reembolso exitoso hasta confirmación del proveedor.

BR-08: dashboard ventas cobradas netas de descuentos y excluyendo envío; pedidos pagados y ticket promedio sobre mismo conjunto y período; definir tratamiento de reembolsos como métrica separada o neta antes de publicar. Umbral de bajo stock inicial propuesto: 3 unidades. Usar stock disponible, no stock físico. No contar pedidos demo.
