# Sistema de diseño y UX

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Identidad
Montserrat (aproximación), regular para cuerpo, medium/semibold para títulos; espaciado editorial en titulares. Paleta propuesta #FAF8F6, #111111, #FFFFFF, #D8D6D2. Usar SVG de logo original con fondo transparente y proporciones controladas. Botones rectangulares, líneas sutiles, iconos lineales, animaciones breves. Respetar preferencia de movimiento reducido.

## Referencia visual
`../prototypes/SEUL_Prototipo_V13.html` contiene las vistas acumuladas. No copiar código de demostración como arquitectura productiva. Las fotos editoriales recortadas tienen limitaciones; generar recursos independientes de alta resolución conservando calce, DTF, etiqueta cosida y colores reales. Evitar texto incrustado en fotos.

| Ruta propuesta | Vista / composición |
|---|---|
| / | Hero editorial, colección por colores, pack, filosofía, footer |
| /shop | Grilla, filtros pertinentes, ordenamiento, vacío |
| /product/:slug | Galería, variantes, cantidad, guía, CTA, pack, detalles |
| /pack | Tres tarjetas independientes, progreso, resumen y CTA |
| /cart | Líneas editables, entrega, cupón, resumen |
| /checkout | Una página, datos/entrega, resumen y único CTA Mercado Pago con nota compacta |
| /track | Número y email, confirmación de solicitud, mensajes no enumerables |
| /order/:token | Confirmación, seguimiento, importes, entrega y reintento |
| /about | Identidad, filosofía, calidad y CTA |
| /policies/:slug | FAQ, envíos, cambios, privacidad, términos, solicitud |
| /admin/login | Acceso autenticado (pendiente de diseño detallado) |
| /admin/* | Sidebar independiente, KPI, tablas, formularios y acciones |

## Componentes
Header con Tienda, Nosotros, Seguir mi pedido; acceso mobile directo a seguimiento y menú hamburguesa. Guía de talles en producto, pack y footer. Footer mobile logo centrado en fila propia y enlaces en dos columnas. Carrito lateral con foco gestionado y cierre Escape; resumen y CTA visibles. Estados loading, error, vacío, agotado, éxito, deshabilitado y confirmación para acciones destructivas.

## Aceptación visual
Comparar con V13 en desktop/mobile; verificar proporciones del logo, recortes, grillas, precios, scroll, legibilidad, navegación, teclado y formularios. En admin priorizar densidad operativa sobre editorial.
