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
| /pack | Configurador por composición obligatoria, con progreso, resumen y CTA. Tres tarjetas en Essential x3 |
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

## Posventa prevista

En «Seguir mi pedido», la vista autenticada mediante token ofrece «SOLICITAR CAMBIO O DEVOLUCIÓN». Permite elegir tipo, prendas, cantidades y motivo, indicar reemplazos por color/talle si aplican y dejar comentarios. Al enviar, confirma la recepción, informa que SEÚL contactará al correo de la compra y permite consultar Nueva, Pendiente o Resuelta. La vista cliente excluye comentarios internos.

El administrador llega desde una notificación del panel al detalle y su primera apertura pasa la solicitud a Pendiente. El detalle incluye «CONTACTAR POR GMAIL», con persona destinataria y asunto precargados desde el pedido histórico. La acción de resolver requiere comentario y separa resultado, condiciones y reemplazos por línea/cantidad de cualquier dato financiero declarado. Los estados de lectura del centro de notificaciones son independientes. El diseño se implementará en las fases de seguimiento y administración de posventa.
## Estados de interacción

- La barra superior mantiene «Envíos a todo el país» y su enlace a Envíos y retiros. Un camioncito lineal de 14 px precede al texto con 8 px de separación. Ambos están centrados y cambian juntos a opacidad 0.65 sobre el mismo fondo. Los enlaces del footer y los iconos interactivos usan esa opacidad. El logo conserva su aspecto.
- En la navegación pública aparece una línea inferior fina sin alterar la altura. En el panel administrativo se mantiene el resaltado de la barra lateral. Los enlaces informativos conservan un subrayado que los identifica dentro del texto.
- El botón primario pasa a `#383838` con texto blanco. Los controles secundarios oscurecen sutilmente el fondo. En cada tarjeta de producto, solo la flecha se desplaza 4 px hacia la derecha.
- Las transiciones usan 200 ms y `ease`. Hover requiere `(hover: hover) and (pointer: fine)`. El foco de teclado permanece visible y el estado activo da respuesta durante la pulsación. Los controles deshabilitados quedan excluidos de los efectos y la preferencia de movimiento reducido elimina la transición.

## Ajustes aprobados de Home y catálogo

- La Home separa Colección Essentials de Pack x3, Pack x3 de Filosofía y Filosofía del footer con margen exterior sobre el fondo general de la tienda. Usa 40 px por encima de 760 px y 24 px hasta 760 px, con los tokens `$space-10` y `$space-6`. Cada sección conserva su espaciado interno y sus fotografías ocupan el mismo espacio.

- El bloque institucional de la Home conserva el manifiesto de V13 y cierra con «100% algodón / 100% argentino». En desktop, la foto y el texto comparten la altura de la fila. En mobile, la foto va sobre el texto. El calce regular fit, el estampado DTF en el pecho y la etiqueta cosida en la manga corresponden a la ficha de producto y a Calidad y materiales.
- La grilla del catálogo usa dos columnas hasta 900 px, tres por encima de 900 px y cuatro desde 1280 px. El panel lateral se conserva. Los destacados de la Home mantienen su propia grilla.
- La lupa de todas las rutas de tienda abre un diálogo centrado con la composición de V13. El campo «Buscar por nombre o color» recibe el foco inicial. Tab permanece dentro del diálogo y Escape o el botón de cierre devuelven el foco a la lupa. Enter y «Ver resultados» cierran el diálogo y abren el catálogo.
- El catálogo usa el parámetro `q` para la búsqueda y muestra el término activo con «Limpiar búsqueda». La búsqueda se combina con los filtros y el ordenamiento de la URL. Limpiar únicamente la búsqueda conserva esos parámetros.

## Ficha de producto

- La ruta `/product/:slug?color=…` mantiene el color seleccionado al llegar desde una tarjeta. Si falta el color o no coincide con una opción, se muestra el primer color seleccionable. El cambio de color reinicia la miniatura, el talle y la cantidad.
- En desktop la galería se ubica junto a la información. Hasta 900 px las miniaturas bajan debajo de la foto y hasta 760 px toda la ficha pasa a una columna. La foto principal reserva su proporción con las dimensiones del recurso, ocupa el ancho disponible y conserva su altura natural al escalar. «Ampliar» se superpone a la esquina inferior derecha de la foto. La altura puede variar al cambiar a una fotografía con otra proporción. El detalle compartido se identifica como referencia de terminación.
- La ampliación y la guía original de talles usan diálogos con foco inicial en Cerrar, cierre por Escape y regreso al control que abrió el diálogo. Las combinaciones ausentes se muestran como deshabilitadas y los mensajes de validación indican el campo que requiere atención.

## Configurador del pack x3

- En `/pack`, cada tarjeta muestra su propia foto, color y talle. Hasta 620 px las tarjetas se apilan con foto y controles lado a lado. El resumen pasa debajo de las tarjetas hasta 1050 px. En anchos mayores permanece a la derecha.
- Al cambiar de color, el talle se conserva si la combinación existe y alcanza la disponibilidad simulada. Los talles sin variante activa se muestran deshabilitados. Se aceptan variantes repetidas dentro de las unidades de muestra. Si se supera el límite, el resumen identifica la prenda que debe revisarse.
- El progreso anuncia las prendas configuradas y el botón se habilita con tres selecciones válidas. La guía de talles reutiliza el diálogo de la ficha. Desde F1.4.3 una confirmación válida abre el carrito lateral. Si la suma con las prendas ya incorporadas excede el inventario simulado, el configurador conserva las selecciones e informa el error.

## Carrito

- El icono del navbar abre el panel y muestra la cantidad total de prendas. Agregar desde la ficha o el pack abre el mismo panel. El diálogo mide hasta 480 px y ocupa el ancho completo hasta 760 px. El encabezado muestra SEÚL, «Tu carrito», el contador secundario y un cierre rectangular. Mantiene el bloqueo del fondo, el foco inicial en «Cerrar carrito», la navegación contenida, Escape y el retorno del foco.
- El listado del panel tiene desplazamiento propio y el resumen queda visible. A 608 px de alto o menos, listado y resumen comparten el desplazamiento bajo el encabezado fijo. El alto se adapta al viewport dinámico y el panel respeta las áreas seguras superior e inferior.
- El panel usa fotos verticales y ubica el selector de cantidad antes de «Quitar». Muestra el precio unitario y, con dos o más unidades, el subtotal identificado. En `/cart` se usan fotos cuadradas, precio unitario bajo los datos y subtotal separado. A 900 px o menos se apilan el detalle y el resumen. El indicador de promoción comunica el descuento aplicado y las unidades que faltan para completar el siguiente pack.
- El resumen beige de `/cart` presenta subtotal, descuento, entrega y código postal o retiro, cupón, importe de entrega, total, CTA y nota de Mercado Pago. El importe final se titula «Total parcial» con envío pendiente y «Total» con cotización o retiro. «Ver carrito» e «Iniciar compra» reutilizan el CTA de tienda. La estimación de $6.500 está rotulada como simulada. El retiro en Gimnasio Titán figura sin costo y el campo informa que no hay cupones disponibles.
- Una línea restaurada con una variante fuera del catálogo o con cantidad superior al inventario de muestra presenta un mensaje y ofrece quitarla o ajustar la cantidad cuando es posible. El CTA del carrito requiere prendas válidas y una modalidad de entrega disponible. El acceso directo a `/checkout` permite elegir la modalidad o calcular una cotización pendiente para prendas válidas.

## Checkout invitado

- El formulario de una página ubica contacto y entrega a la izquierda y el resumen a la derecha. Hasta 900 px el resumen se apila debajo del formulario. Los mensajes de error acompañan cada campo y el foco va al primer campo que requiere corrección.
- Se conserva la modalidad del carrito y se reutiliza su estimación por código postal. En envío, cambiar el código postal o una provincia o localidad ya ingresada invalida la estimación. Calcular de nuevo requiere las tres referencias del destino. En retiro se ocultan los campos de domicilio y aparece la dirección aprobada de Gimnasio Titán.
- El resumen comparte importes y descuentos con el carrito. El único CTA de pago es «Continuar a Mercado Pago», seguido de una nota compacta de pago seguro y selección de medio de pago. La pantalla identifica el envío y el pago como simulaciones. Al terminar la simulación el carrito permanece disponible.
- «Datos de contacto» y «Entrega» conservan sus leyendas numeradas con una línea divisoria de ancho completo por encima. El aviso de novedades va debajo del teléfono y el aviso de retiro debajo de la dirección. El checkout de simulación aclara que las notificaciones por email estarán disponibles más adelante.
- Las líneas de subtotal, descuento y entrega comparten el mismo espaciado. La cotización simulada figura como «Envío estimado» en el resumen. El total mantiene el separador superior. Debajo del CTA, la identificación tipográfica de Mercado Pago, el candado, la nota de selección de medio de pago y la aclaración de simulación se centran.
