# Requerimientos funcionales

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

| ID | Requerimiento | Criterio de aceptación |
|---|---|---|
| RF-01 | Home editorial y catálogo adaptable | Solo se muestran categorías publicadas con contenido; colores visibles aun con un modelo. |
| RF-02 | Catálogo con búsqueda, filtros de color/talle y ordenamiento | Resultados y contador coherentes; estado vacío recuperable. |
| RF-03 | Ficha con galería, color, talle, cantidad, guía de talles y descripción | Cambiar color actualiza fotos; combinaciones agotadas no se compran. |
| RF-04 | Pack configurable de tres prendas | Permite repetir o mezclar talles/colores elegibles; exige tres variantes válidas. |
| RF-05 | Carrito lateral y página de carrito sincronizados | Agrupa variante idéntica, permite editar/quitar y persiste referencias localmente. |
| RF-06 | Descuentos automáticos y cupones | Servidor recalcula reglas vigentes y explica ahorro; cupón inválido no cambia precio. |
| RF-07 | Cotización y elección de entrega | Envío a domicilio o retiro gratuito; precio/plazo informado antes del pago, si disponible. |
| RF-08 | Checkout invitado | Nombre, apellido, email, teléfono; dirección, localidad, provincia y CP si envío. Retiro no exige domicilio. |
| RF-09 | Pago Mercado Pago | Un botón inicia checkout externo; retorno no confirma por sí solo el pago. |
| RF-10 | Confirmación y seguimiento | Estados aprobado/pendiente/rechazado y entrega; detalle y totales históricos. |
| RF-11 | Consultar pedido | Número y email solicitan enlace seguro; acceso desde navegación y footer. |
| RF-12 | Páginas institucionales | Nosotros, FAQ, envíos, privacidad, términos y cambios accesibles. |
| RF-13 | Posventa | Solicitud vinculada a pedido/producto; motivo, tipo, historial; rechazo justificado. |
| RF-14 | Emails | Confirmación, pago, preparación, envío, retiro, entrega y reclamo; registro de resultado. |
| RF-15 | Autenticación admin | Solo administrador autorizado accede y modifica recursos. |
| RF-16 | Dashboard | Ventas cobradas, pedidos pagados, ticket promedio, pendientes, ranking y stock bajo; filtro temporal. |
| RF-17 | ABM productos | Nombre, slug, descripción, categoría, precio, fotos, estado y variantes; publicación validada. |
| RF-18 | Inventario | SKU único, stock por variante, ingresos/egresos/ajustes con motivo e historial, no negativo. |
| RF-19 | Pedidos admin | Buscar/filtrar, detalle, actualizar entrega, tracking, observaciones e historial. Pago confirmado por proveedor. |
| RF-20 | Clientes | Registro por email normalizado; historial y total pagado; sin credenciales de comprador. |
| RF-21 | Promociones admin | Tipo pack/porcentaje/fijo, elegibilidad, cupón, vigencia, usos, activación; validación. |
| RF-22 | Configuración | Punto de retiro, contacto, horarios, umbral y parámetros logísticos editables. |
| RF-23 | Devoluciones admin | Solicitudes, estados, resolución, reposición si corresponde y reembolso verificado. |

## Exclusiones iniciales
Cuentas comprador, favoritos, reseñas, fidelización, campañas automatizadas, carritos abandonados y WhatsApp automatizado. El enlace manual a WhatsApp administrativo es opcional si hay teléfono.
