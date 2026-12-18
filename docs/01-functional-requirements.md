# Requerimientos funcionales

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

| ID | Requerimiento | Criterio de aceptación |
|---|---|---|
| RF-01 | Home editorial y catálogo adaptable | Solo se muestran categorías publicadas con contenido; colores visibles aun con un modelo. |
| RF-02 | Catálogo con búsqueda, filtros de color/talle y ordenamiento | Resultados y contador coherentes; estado vacío recuperable. |
| RF-03 | Ficha con galería, color, talle, cantidad, guía de talles y descripción | Cambiar color actualiza fotos; combinaciones agotadas no se compran. |
| RF-04 | Packs de composición fija | Cada pack requiere productos y cantidades exactas. El comprador elige color y talle dentro de cada componente. El carrito reconoce automáticamente composiciones completas repetibles. Essential x3 exige tres remeras Essential. |
| RF-05 | Carrito lateral y página de carrito sincronizados | Agrupa variante idéntica, permite editar/quitar y persiste referencias localmente. |
| RF-06 | Descuentos automáticos y cupones | Servidor recalcula reglas vigentes y explica ahorro; cupón inválido no cambia precio. |
| RF-07 | Cotización y elección de entrega | Envío a domicilio o retiro gratuito; precio/plazo informado antes del pago, si disponible. |
| RF-08 | Checkout invitado | Nombre, apellido, email, teléfono; dirección, localidad, provincia y CP si envío. Retiro no exige domicilio. |
| RF-09 | Pago Mercado Pago | Un botón inicia checkout externo; retorno no confirma por sí solo el pago. |
| RF-10 | Confirmación y seguimiento | Estados aprobado/pendiente/rechazado y entrega; detalle y totales históricos. |
| RF-11 | Consultar pedido | Número y email solicitan enlace seguro; acceso desde navegación y footer. |
| RF-12 | Páginas institucionales | Nosotros, FAQ, envíos, privacidad, términos y cambios accesibles. |
| RF-13 | Posventa para invitados | Desde seguimiento seguro, solicitar cambio o devolución por líneas/cantidades, motivo y comentarios opcionales, con reemplazo cuando corresponda. Validar pertenencia y unidades disponibles para solicitar. Confirmar recepción, canal de contacto por email y estado visible sin notas internas. |
| RF-14 | Emails | Confirmación, pago, preparación, envío, retiro, entrega y reclamo; registro de resultado. |
| RF-15 | Autenticación admin | Correo y contraseña por invitación, TOTP obligatorio, membresía activa y operaciones limitadas al rol. Consultar matriz y reautenticación en el [plan F2.2](14-f2.2-technical-plan.md). |
| RF-16 | Dashboard | Ventas cobradas, pedidos pagados, ticket promedio, pendientes, ranking y stock bajo; filtro temporal. |
| RF-17 | ABM productos | Nombre, slug, descripción, categoría, precio base, precio opcional por variante, fotos compartidas por color, estado y variantes. Publicación validada. |
| RF-18 | Inventario | SKU único, stock por variante, ingresos/egresos/ajustes con motivo e historial, no negativo. |
| RF-19 | Pedidos admin | Buscar/filtrar, detalle, actualizar entrega, tracking, observaciones e historial. Pago confirmado por proveedor. |
| RF-20 | Clientes | Registro por email normalizado; historial y total pagado; sin credenciales de comprador. |
| RF-21 | Promociones admin | Versiones de pack de precio fijo, porcentaje e importe fijo, vigencia, usos y acumulación configurable desactivada por defecto. El pack usa composición obligatoria. Los ámbitos y cupones se validan según su tipo. |
| RF-22 | Configuración | Punto de retiro, contacto, horarios, umbral, duración inicial de reserva configurable de 30 minutos y parámetros logísticos editables según fase. |
| RF-23 | Posventa administrativa | Notificación interna al recibir una solicitud. Primera apertura pasa de Nueva a Pendiente, resolución con comentario pasa a Resuelta. Detalle, contacto externo por Gmail y registro histórico. La resolución no ejecuta reembolso, stock, pedido ni envío. |

### Detalle de RF-13 y RF-23

El centro de notificaciones es reutilizable y conserva lectura por administrador por separado del estado comercial. El detalle autorizado reúne números de solicitud y pedido, contacto histórico, creación, tipo, variantes originales y solicitadas, cantidades, motivos, comentarios e importes históricos. El botón «CONTACTAR POR GMAIL» abre Gmail con el destinatario histórico y el asunto codificados. El intercambio ocurre fuera de SEÚL, sin API, OAuth ni almacenamiento de conversaciones.

Al resolver se guarda resultado (cambio, devolución, cancelada u otro), comentario requerido, fecha y admin. Se pueden registrar por línea y cantidad condiciones buenas o malas de recepción y variantes realmente entregadas. La declaración administrativa de devolución de dinero y su importe opcional quedan separados de los registros financieros verificados. Se conserva el historial de las solicitudes resueltas. Las reglas de importe proporcional y los puntos pendientes están en [07-business-rules.md](07-business-rules.md).

## Exclusiones iniciales
Cuentas comprador, favoritos, reseñas, fidelización, campañas automatizadas, carritos abandonados y WhatsApp automatizado. El enlace manual a WhatsApp administrativo es opcional si hay teléfono.
