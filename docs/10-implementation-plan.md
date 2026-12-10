# Plan de implementación y aceptación

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Revisión de V13
Se inspeccionó el HTML fuente: contiene vistas públicas, carrito, checkout, consulta/seguimiento, páginas informativas y admin con productos, inventario, pedidos, clientes, promociones, devoluciones y configuración. Se observaron funciones de demo y datos locales: administración no alimenta catálogo público; promociones públicas fijas; devoluciones públicas no conectadas; pedidos en memoria; pago y envío simulados; admin sin autenticación; funciones redefinidas por iteraciones (p. ej. openProduct/openPack). No se realizó prueba de renderizado ni E2E. Usar como referencia de diseño, no como base de lógica productiva.

| Fase | Entregable | Criterio de salida |
|---|---|---|
| 0 | Cerrar pendientes comerciales y recursos gráficos; revisar V13 | decisiones registradas, datos reales, revisión visual mobile/desktop |
| 1 | Repo, Vite/TS, routing, Sass, layouts, componentes, CI | build, lint, typecheck, navegación y pruebas base |
| 2 | Infraestructura local y 16 entidades iniciales en F2.1. Auth administrativo, API autorizada, Cloudinary e integración React según el [plan F2.2](14-f2.2-technical-plan.md) | reset reproducible, tablas cerradas desde su creación, catálogo sintético y pruebas de identidad, autorización y multimedia |
| 3 | Admin productos/inventario y catálogo público conectado | publicar/editar se refleja en tienda; stock y SKU válidos |
| 4 | Motor precios/promos, carrito, cotización, reservas | casos unitarios pack, concurrencia, cupones, expiración |
| 5 | Checkout, pedidos, Mercado Pago y reconciliación | flujo sandbox, webhooks duplicados/tardíos, totales correctos |
| 6 | Logística, seguimiento seguro, emails, posventa | retiro/envío, tracking, tokens, notificaciones, devoluciones |
| 7 | Admin pedidos/clientes/promos/configuración/dashboard y resolución simplificada de posventa | datos consistentes, notificaciones internas, resoluciones auditadas y métricas verificadas |
| 8 | Políticas definitivas, QA, SEO, accesibilidad, backups, deploy | aceptación integral, staging aprobado, recuperación probada |

## Casos mínimos de aceptación
| ID | Escenario | Resultado |
|---|---|---|
| AC-01 | 3 variantes distintas de Essential al precio base | $60.000 antes del envío |
| AC-02 | 4 y 6 Essential al precio base | $85.000 y $120.000 |
| AC-03 | quitar unidad de pack | recalcula sin descuento si quedan dos |
| AC-04 | dos checkouts por última unidad | solo una reserva exitosa |
| AC-05 | precio manipulado en navegador | servidor ignora importe y recalcula |
| AC-06 | retiro | domicilio no requerido, envío $0, dirección correcta |
| AC-07 | envío sin cotización válida | no inicia pago hasta resolver cotización |
| AC-08 | webhook repetido | un consumo de stock y un evento comercial |
| AC-09 | cobro tardío verificado con reserva terminal | Recuperar con reserva nueva si el pedido es apto y hay stock completo. En otro caso, excepción y cumplimiento bloqueado |
| AC-10 | retorno de MP sin confirmación | estado pendiente, sin falso éxito |
| AC-11 | consulta con email incorrecto | respuesta genérica, sin datos de pedido |
| AC-12 | anon intenta editar inventario | denegado por backend/RLS |
| AC-13 | egreso superior a disponible | rechazo sin movimiento parcial |
| AC-14 | publicación/archivo admin | catálogo actualizado, historial intacto |
| AC-15 | devolución de cantidad excesiva | rechazo validado |
| AC-16 | 360 px y navegación teclado | sin overflow, logo proporcionado, foco y controles accesibles |
| AC-17 | proveedor no responde | error recuperable, sin duplicar operación |
| AC-18 | reembolso pendiente | no se informa éxito hasta confirmación |
| AC-19 | pack mixto y componente faltante | 1 pantalón + 1 remera no aplica. 1+2 aplica una vez, 1+3 deja una remera individual, 2+4 aplica dos veces y 0+3 no aplica |
| AC-20 | cambio de precio base o de configuración de plazo | Pedido conserva precio efectivo y reserva conserva vencimiento. Precio personalizado cero se respeta |
| AC-21 | dos aperturas y una resolución de solicitud | Una transición a pendiente, una resolución con comentario, lecturas independientes y ningún efecto financiero/logístico automático |
| AC-22 | descuento proporcional con resto y SKU mixto | Asignaciones exactas al centavo, trazabilidad de unidades promocionadas e individuales, devolución sin repricing |

## Definition of Done
Código versionado, revisión, migraciones y rollback documentados, pruebas unitarias/integración/E2E, RLS verificada, accesibilidad básica y responsive, manejo de error/empty/loading, sin secretos, documentación actualizada. Antes de lanzamiento validar normativa argentina vigente y textos legales con asesoramiento apropiado; confirmar mecanismos de arrepentimiento, garantías, datos fiscales y privacidad. No publicar demo.

## Decisiones abiertas prioritarias
Nombre y stock reales, reglas entre promociones superpuestas, elección de unidades con precio distinto, horarios y contacto, políticas legales de posventa, impuestos y numeración, logística, proveedor email, recuperación, fotografías, vigencia de preferencias de pago y retención. Los detalles de los bloqueos por fase figuran en [13-database-model-audit.md](13-database-model-audit.md#12-decisiones-comerciales-pendientes).
