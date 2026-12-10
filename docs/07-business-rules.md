# Reglas de negocio

Las reglas de equipo administrativo, disponibilidad pública y ciclo multimedia se rigen por las decisiones B02–B04 del [plan técnico F2.2](14-f2.2-technical-plan.md). Owners activos comparten privilegios y debe quedar al menos uno. La limpieza de imágenes sin referencias se inicia de inmediato; se elimina la propuesta de conservación voluntaria de treinta días. Las transformaciones aprobadas se delegan al proveedor.

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Precio y promociones
BR-01: precio efectivo de la variante = precio personalizado si existe, o precio base del producto. La Remera Essential tiene precio base de $25.000. El pack Essential x3 exige tres Remeras Essential y cuesta $60.000. Se eligen libremente colores y talles disponibles dentro del mismo componente. Se aplica automáticamente y se repite por composiciones completas. Para 3, 4 y 6 Essential al precio base, el total de prendas es $60.000, $85.000 y $120.000 respectivamente. El envío se suma aparte.

BR-02: tipos versionados `percentage`, `fixed_discount` y `fixed_pack_price`. Acumulación configurable, desactivada por defecto. Para un precio fijo por pack, cada componente exige un producto y una cantidad entera positiva. Las variantes disponibles de ese producto pueden mezclarse. La cantidad de packs completos es el mínimo de los cocientes enteros unidades disponibles en carrito / cantidad requerida, calculado por componente luego de excluir unidades ya asignadas a otra instancia del mismo pack. Ejemplo hipotético Urban, con 1 pantalón y 2 Essential: combinaciones 1+1, 1+2, 1+3, 2+4 y 0+3 producen respectivamente 0, 1, 1, 2 y 0 packs. Los sobrantes se cobran individualmente, salvo otra promoción autorizada. La composición determina el pack. Los ámbitos de elegibilidad se reservan para descuentos convencionales.

El descuento de cada instancia es la diferencia positiva entre el bruto ordinario de sus unidades y el precio fijo del pack. Si la diferencia es cero o negativa, la promoción no eleva el precio. El reparto es proporcional al precio ordinario de cada unidad beneficiada. Propuesta técnica: hacer división exacta en centavos con aritmética entera o decimal exacta, asignar los pisos y distribuir centavos restantes por mayor resto, con desempate por orden estable de línea y ordinal de unidad. La suma coincide con el descuento aplicado. Conservar unidades y asignaciones históricas, incluso en líneas mixtas. Topes de usos y reservas de cupón son transaccionales. Prioridad entre packs superpuestos, selección de variantes con precios efectivos distintos y orden de promociones acumulables quedan pendientes antes de habilitar esos escenarios.

Cualquier promoción, incluso si se habilita la acumulación, mantiene el neto entre cero y el precio ordinario y registra únicamente efectos realmente aplicados.

## Stock
BR-03: `on_hand` es saldo comercial por SKU, descontado al reconocer una venta. `available = on_hand - reserved` y `0 ≤ reserved ≤ on_hand`. El saldo reservado coincide con el detalle activo. Toda operación agrupa SKU y toma locks en orden estable. Balance, detalle y movimientos se actualizan atómicamente con idempotencia de efectos y reconciliación posterior. La reserva dura **30 minutos inicialmente**, configurable, y conserva su propio vencimiento. Solo `active` transita a `consumed`, `expired` o `released`. Expiración y reconocimiento de pago comparten protocolo de bloqueo y verifican el estado bajo lock. Una reserva terminal nunca se reactiva.

Movimientos en términos de deltas `on_hand / reserved`: ingreso `+q / 0`, reserva `0 / +q`, consumo `−q / −q`, liberación o expiración `0 / −q`, ajuste autorizado `±q / 0` y reposición autorizada `+q / 0`. Cada efecto guarda motivo, operación de origen y actor o sistema. Los ajustes respetan el saldo reservado.

## Estados independientes
| Dominio | Estados propuestos |
|---|---|
| Pago | pending, approved, rejected, partially_refunded, refunded; conservar estado bruto proveedor |
| Pedido | pending, confirmed, preparing, shipped, ready_for_pickup, delivered, cancelled |
| Envío | pending, created, dispatched, in_transit, delivered, exception, returned |
| Reserva | active, consumed, released, expired |
| Posventa | `new` Nueva → `pending` Pendiente → `resolved` Resuelta |

BR-04: pago aprobado habilita confirmación. confirmed → preparing → shipped → delivered para envío; confirmed → preparing → ready_for_pickup → delivered para retiro (mostrar “Retirado”). Cancelación excepcional registrada con motivo; no confundir cancelación y reembolso. No avanzar entrega sin pago aprobado salvo política futura explícita. No permitir edición manual del estado financiero como en el demo: reconciliar contra proveedor. Registrar cambios y actor.

BR-05: preferencias de pago, cobros del proveedor y reconocimiento comercial son registros distintos. Verificar cada cobro con el proveedor e importes, moneda y referencia antes de aplicar efectos. Si el cobro aprobado es tardío, comprobar bajo lock que el efecto no exista y que el pedido siga apto. Si hay disponibilidad para todas las variantes, crear y consumir una reserva nueva en la misma transacción y reconocer el cobro una sola vez. Si falla la recuperación, registrar excepción y bloquear el cumplimiento. Conservar cobros adicionales para conciliación, sin repetir pedido, inventario, entrega ni notificaciones comerciales. Vigencia de preferencias, acreditación diferida, cardinalidad externa y tratamiento financiero de duplicados se definen al integrar Mercado Pago.

BR-06: cliente por email normalizado; conservar contacto/dirección en pedido; cambios posteriores no alteran historial. Retiro gratuito; domicilio requiere cotización válida. No publicar envío gratis no aprobado.

BR-07: cambios y devoluciones se reciben por seguimiento seguro y se gestionan administrativamente por correo externo. Cada solicitud usa líneas del mismo pedido y cantidades enteras, con motivos, comentarios opcionales y reemplazos solicitados cuando corresponda. Bajo lock, las unidades comprometidas en solicitudes activas más las ya utilizadas no superan lo comprado. Crear en `new` y emitir una notificación administrativa. La primera apertura autorizada pasa a `pending` una vez. Resolver con comentario obligatorio, resultado estructurado, fecha y admin responsable. Conservar la historia. Resultado, condición de recepción y variante entregada se registran por línea y cantidad cuando corresponda. Las lecturas de notificaciones tienen un estado independiente.

El importe por devolución parcial corresponde al importe proporcional efectivamente pagado por las unidades devueltas según sus snapshots, sin recalcular la promoción original. La imputación entre unidades idénticas con netos distintos, los cambios de distinto precio y los gastos logísticos quedan pendientes. Una resolución administrativa puede registrar una declaración de devolución de dinero, pero el estado financiero se obtiene del proveedor. Resolver no dispara reembolso, stock, pedido, envío ni confirmación financiera. Stock y reembolsos externos se gestionan por operaciones autorizadas independientes, con referencia opcional a la solicitud. Conservar `refunds` para operaciones reales y conciliación futura.

BR-08: dashboard ventas cobradas netas de descuentos y excluyendo envío; pedidos pagados y ticket promedio sobre mismo conjunto y período; definir tratamiento de reembolsos como métrica separada o neta antes de publicar. Umbral de bajo stock inicial propuesto: 3 unidades. Usar stock disponible, no stock físico. No contar pedidos demo.
