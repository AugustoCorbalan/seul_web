# Registro de desarrollo

## Estado inicial — 2026-12-05
- Documentación v1.0 y prototipo V13 disponibles.
- Preparación de repositorio: paquete inicial, AGENTS.md, roadmap y assets separados.
- Próxima tarea: F1.1. Estado: pendiente; no se ha inicializado Vite ni ejecutado pruebas de aplicación.
- Pendientes de negocio: ver 00-overview.md y 10-implementation-plan.md.
- Pendientes visuales: confirmar tipografía exacta, recursos de alta resolución y renderizado integral.

## Formato para cada tarea
- ID y fecha:
- Estado (pendiente / en curso / bloqueada / completada):
- Cambios y archivos:
- Comandos ejecutados y resultados:
- Criterios de aceptación verificados:
- Decisiones y limitaciones:
- Próxima tarea:

## F1.1 — 2026-12-05

- **Estado** Completada. Se inicializó la aplicación en la raíz existente con npm y lockfile.
- **Archivos creados** `package.json`, `package-lock.json`, `index.html`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `src/main.tsx`, `src/app/App.tsx`, `src/app/App.test.tsx`, `src/test/setup.ts` y `src/styles/base.scss`. Se agregaron 24 archivos `.gitkeep` en los directorios vacíos previstos bajo `src/`.
- **Archivos actualizados** `README.md` con instalación, ejecución y verificaciones, y este registro. Git confirmó que el resto de las especificaciones, el prototipo V13 y los recursos gráficos quedaron intactos.
- **Instalación** `npm install` y `npm ci` finalizaron correctamente con Node.js 26.13.1 y npm 11.20.0. `npm ci` instaló 271 paquetes y reportó cero vulnerabilidades. npm avisó sobre scripts de instalación de `@parcel/watcher` y `esbuild` sin autorización explícita. Las verificaciones pasaron con la configuración existente.
- **Verificaciones** `npm run lint` y `npm run typecheck` finalizaron sin errores. `npm test` aprobó 1 prueba de renderizado con Testing Library y jsdom. `npm run build` generó HTML, JavaScript y CSS en `dist/`. `npm run format:check` aprobó. La vista previa local devolvió HTTP 200 para los tres artefactos. El primer intento de esta comprobación falló porque PowerShell alteró el carácter acentuado de la aserción al pasarlo por entrada estándar. Se corrigió la aserción y se repitió la verificación.
- **Decisiones** TypeScript estricto y ESLint 10 con configuración plana. Se sustituyó ESLint 9 después de que npm lo informara fuera de soporte. El lockfile registra React 19.3.1, Vite 7.3.8, TypeScript 5.9.3 y Vitest 4.1.12, además de las versiones exactas de React Router, TanStack Query, React Hook Form, Zod, Sass y demás dependencias.
- **Límites** Se reservó la estructura de `src/` y se implementó un encabezado mínimo para verificar el arranque. Las rutas, los layouts y la interfaz visual corresponden a tareas posteriores. La verificación de renderizado fue en jsdom. La revisión en navegador, los anchos de pantalla, el foco y la comparación visual con V13 quedan para las tareas de interfaz. No se encontraron contradicciones que bloqueen F1.1.
- **Próxima tarea** F1.2, pendiente de autorización.

## F1.2 — 2026-12-05

- **Estado** Completada. Una SPA con navegación pública y administrativa en layouts separados. El panel indica modo demostración y usa `noindex`. Las páginas contienen encabezados provisionales y carecen de datos sensibles.
- **Archivos creados** `src/app/config/navigation.ts`, `src/app/providers/AppProviders.tsx`, `src/app/router/AppRoutes.tsx`, `src/components/layout/{BrandLogo,SkipLink}.tsx`, `src/components/shared/PlaceholderPage.tsx`, `src/components/ui/{ButtonLink,Icon}.tsx`, `src/layouts/StoreLayout/{StoreLayout.tsx,StoreLayout.scss,StoreHeader.tsx,StoreFooter.tsx}`, `src/layouts/AdminLayout/{AdminLayout.tsx,AdminLayout.scss,AdminPage.tsx}` y `src/styles/_tokens.scss`.
- **Archivos actualizados** `src/app/{App.tsx,App.test.tsx}`, `src/styles/base.scss`, `package.json`, `package-lock.json`, `README.md` y este registro. El prototipo y los assets originales quedaron intactos.
- **Rutas públicas** `/`, `/shop`, `/about`, `/about/calidad`, `/track`, `/pack`, `/cart`, `/size-guide` y `/policies/{faq,envios,cambios,solicitud,privacidad,terminos}`. Las rutas de pack, carrito y seguimiento son destinos provisionales. La lupa dirige a Tienda. Cada layout tiene una página de ruta desconocida con regreso a su inicio.
- **Rutas administrativas** `/admin` y sus secciones `productos`, `inventario`, `pedidos`, `clientes`, `promociones`, `devoluciones` y `configuracion`.
- **Decisiones** React Router con navegación por historial y TanStack Query con un cliente global, sin consultas. Montserrat Variable 5.3.0 servida como WOFF2 local. Se reutilizó el PNG transparente del encabezado V13, verificado byte a byte, para conservar el lockup y sus proporciones. Instagram conserva la presencia visual del prototipo sin asignarle una URL no confirmada.
- **Aclaración comercial** La cobertura nacional mediante Correo Argentino está aprobada. La barra superior de la tienda muestra «Envíos a todo el país» y conserva su enlace a `/policies/envios`. La integración logística y la validación de disponibilidad por código postal se implementarán en su etapa del roadmap.
- **Verificación de la corrección** Se actualizó la prueba de cabecera para comprobar el texto y su enlace. Lint, typecheck, tests (7 aprobados), build y format:check pasaron nuevamente. Chrome headless confirmó que la franja conserva su altura de 33 px y cabe sin desbordamiento a 360, 768 y 1440 px, con foco visible al acceder por teclado. Las capturas `franja-corregida-*.png` muestran el texto actualizado.
- **Comandos y resultados** `npm install @fontsource-variable/montserrat`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y `npm run format:check` exitosos. Vitest aprobó 7 pruebas de navegación, menú, foco, separación del panel y rutas desconocidas. Se corrigió una aserción que identificaba cualquier encabezado como cabecera de tienda.
- **Navegador y comparación** Chrome 158 headless sirvió la compilación y abrió V13 a 360, 768 y 1440 px. Se recorrió la navegación por teclado, se comprobó foco visible, salto al contenido, cierre con Escape y foco al navegar. Se midieron ambos layouts y el menú abierto sin desbordamiento horizontal. La cabecera y la caja del logo coinciden con las medidas de V13 y el footer quedó entre 2 y 4 px de diferencia en altura. Se revisaron las capturas comparativas de navbar, footer y sidebar. Las capturas locales quedaron en `test-results/f1.2/`.
- **Limitaciones** Las comprobaciones de navegador se realizaron en Chrome con viewports emulados. La zona central conserva el espacio de las páginas provisionales. Home, catálogo, flujo de compra, autenticación y operaciones administrativas siguen sus tareas específicas.
- **Próxima tarea** F1.3, pendiente de autorización.

## F1.3 — 2026-12-05

- **Estado** Completada. La Home en `/` incorpora hero editorial, destacados, pack x3 e identidad y materiales. `/shop` incorpora búsqueda desde la lupa, filtros por color y talle, contador, ordenamiento, limpieza y estado sin resultados. `/product/:slug?color=…` abre la ficha provisional y `/pack` conserva su destino provisional.
- **Archivos creados** `src/features/home/HomePage.{tsx,scss}`, `src/features/catalog/{CatalogPage.tsx,CatalogPage.scss,Catalog.test.tsx,ProductGrid.tsx,ProductGrid.scss,Collection.scss,catalog.ts,collection.ts,fixtures.ts,useCatalog.ts}` y `src/features/products/ProductPlaceholderPage.tsx`.
- **Archivos actualizados** `src/app/{App.test.tsx,router/AppRoutes.tsx}`, `src/layouts/StoreLayout/{StoreHeader.tsx,StoreLayout.tsx,StoreLayout.scss}`, `README.md` y este registro.
- **Datos y decisiones** El repositorio de muestra contiene un producto, variantes color/talle con SKU y una foto por color. La capa de consulta proyecta tarjetas por producto y color. El contrato `CatalogRepository` y TanStack Query desacoplan los componentes del origen de datos. Los importes se guardan en centavos y los términos comerciales se centralizan en `collection.ts`. Los filtros se combinan entre dimensiones y admiten varias selecciones dentro de cada una. Búsqueda, filtros y orden quedan en la URL. El prototipo dibujaba el filtro de talle sin aplicarlo. F1.3 lo aplica a las combinaciones simuladas y omite cantidades y disponibilidad real.
- **Verificaciones** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y `npm run format:check` exitosos. Vitest aprobó 13 pruebas en 2 archivos. Se cubrieron renderizado, proyección de variantes, filtros, búsqueda, orden, vacío, limpieza y navegación.
- **Navegador y comparación** Chrome 158 headless a 360, 768 y 1440 px. Se verificaron navegación por teclado y foco visible, filtros en panel lateral y plegable, búsqueda desde la lupa, destino de ficha, altura y proporciones de imágenes y correcta visualización del pack. Las medidas redondeadas de las siete imágenes de la Home y las cuatro del catálogo coincidieron con V13. Sin overflow horizontal ni errores de consola en los recorridos. Se revisaron los seis pares de capturas bajo `test-results/f1.3/`, excluidos de Git.
- **Diferencias y límites** El catálogo incorpora un buscador en línea y una aclaración sobre combinaciones de muestra. La Home explicita el calce regular, el estampado DTF y la etiqueta cosida. Se conservó la disposición de V13 para cuatro colores sin rellenar la última fila de desktop con productos ficticios. Se usaron los recortes locales de V13, sin restos de texto ajeno a las prendas. Las fotos definitivas, colores y talles efectivos, e inventario real siguen pendientes.
- **Próxima tarea** F1.4, pendiente de autorización.

### Ajustes de revisión de F1.3

- Se retiró de la Home el párrafo técnico adicional y se preservaron sus datos. El bloque institucional vuelve a los textos de V13. La foto ocupa toda la altura de su columna con `object-fit: cover` y conserva la posición sobre el texto en mobile.
- La grilla del catálogo usa 2, 3 o 4 columnas según el ancho. Los cortes están en 900 y 1280 px y conservan el panel de filtros. La grilla de destacados de la Home se mantiene.
- La lupa abre `StoreSearch`, un diálogo nativo con foco inicial en el campo, Tab contenido y retorno de foco al cerrar sin navegar. El formulario confirma con Enter o «Ver resultados». El catálogo muestra el término activo y permite retirar solo `q`, conservando los demás filtros y el orden.
- Se actualizaron `HomePage.{tsx,scss}`, `ProductGrid.scss`, `CatalogPage.{tsx,scss}`, `Catalog.test.tsx`, `StoreHeader.tsx`, `_tokens.scss`, `README.md` y `03-ui-ux-design-system.md`. Se crearon `StoreSearch.{tsx,scss}`. Sin dependencias nuevas.
- Pasaron `npm run lint`, `npm run typecheck`, `npm test` (17 pruebas en 2 archivos), `npm run build` y `npm run format:check`. Se corrigieron el tipo de un elemento en la prueba y su formato antes de repetir los comandos.
- Chrome 158 headless a 360, 768, 1024 y 1440 px confirmó 2, 2, 3 y 4 columnas respectivamente, igualdad de alturas cuando foto y texto están en columnas, y ausencia de desbordamientos y errores de consola en los recorridos. También se comprobó Enter, el ciclo de Tab, Escape, el botón de cierre, la recuperación de foco, la búsqueda combinada con filtros y la persistencia al recargar y recorrer el historial. Las capturas actualizadas de Home, catálogo y modal a 360, 768 y 1440 px quedaron en `test-results/f1.3-review/`, fuera de Git. La comprobación se hizo con viewports emulados.

### Espaciado editorial de la Home

- Se aplicó un margen exterior reutilizable al final de Colección Essentials, Pack x3 y Filosofía con el fondo general de la tienda. El token nuevo `$space-10` aporta 40 px y el existente `$space-6` aporta 24 px hasta el corte compacto de 760 px. El espaciado interno y la composición de las imágenes se conservaron.
- Se actualizaron `HomePage.tsx`, `HomePage.scss`, `_tokens.scss` y `03-ui-ux-design-system.md`. Pasaron lint, typecheck, build, format:check y las 17 pruebas.
- Chrome 158 headless midió 24 px en los tres intervalos a 360 px y 40 px a 768, 1024 y 1440 px. Los márgenes mostraron el fondo `#FAF8F6` de la tienda. La foto y el texto institucional conservaron la alineación en columnas y el apilado continuo en mobile. Sin desbordamiento horizontal ni errores de consola. Las capturas completas quedaron en `test-results/f1.3-spacing/`, fuera de Git.

### Estados de interacción visual

- Se retiró el subrayado global en hover. La franja superior conserva texto y destino, y aplica opacidad solo al texto para mantener el fondo. Se definieron línea fina para navegación pública, opacidad para enlaces del footer e iconos, gris oscuro para primarios, oscurecimiento suave para secundarios y movimiento de 4 px para la flecha de producto. Los logos y enlaces informativos conservan su tratamiento propio.
- Se actualizaron los tokens y se agregó `src/styles/_interactions.scss` para aplicar hover solo con puntero fino compatible, excluir deshabilitados y conservar la respuesta activa. El foco visible y la reducción de movimiento siguen vigentes.
- Pasaron lint, typecheck, build, format:check y 17 pruebas. En Chrome 158 headless a 1440 px se comprobaron los estados normal, hover, focus-visible y active de barra superior, navegación, logos, footer, botones primarios, controles secundarios, iconos, tarjetas y barra lateral administrativa. También se verificaron subrayado informativo, movimiento reducido, deshabilitados nativos y ARIA, y ausencia de desplazamiento de los componentes al hacer hover.
- Chrome con emulación táctil a 360 px verificó que el filtro responde al toque y pierde el estado visual de pulsación al terminar la transición. No quedó hover persistente ni se observaron desbordamiento horizontal o errores de consola. No se usaron dispositivos físicos.

### Ícono de envío en la barra superior

- Se agregó un camioncito lineal decorativo al sistema `Icon` y se usó dentro del enlace a `/policies/envios`. Tiene 14 px y una separación de 8 px, comparte el color y la transición de opacidad del texto y queda fuera del nombre accesible.
- Pasaron lint, typecheck, build, format:check y 17 pruebas. Chrome headless a 360, 768 y 1440 px confirmó alineación vertical, ausencia de desbordamiento, 33 px de altura redondeada en la barra y la altura habitual del navbar inferior. Se verificaron hover sin subrayado y foco de teclado visible. Las capturas quedaron en `test-results/f1.3-shipping-icon/`.

## F1.4.1 — Ficha de producto y selección de variantes

- **Estado** Completada. `/product/:slug?color=…` reemplaza la vista provisional con migas de pan, galería y ampliación, selectores, cantidad editable, guía original, detalles desplegables, oferta del pack y tarjetas de otros colores. Los errores de carga, la carga inicial y los slugs inexistentes tienen estados propios.
- **Datos y contrato** `CatalogRepository` sigue siendo el origen único. TanStack Query comparte la caché de productos publicados entre catálogo y ficha. Los fixtures agregan identificadores de variante, descripción, datos opcionales de colección y pack, guía original, fotografías adicionales por color y referencias compartidas. `PurchaseSelection` entrega `productId`, `variantId` y `quantity` al consumidor de compra cuando exista. Por ahora, una selección válida solo muestra un aviso de simulación.
- **Decisiones** Se usa el primer color seleccionable cuando el parámetro falta o es inválido. Cambiar de color reinicia la foto, el talle y la cantidad. Los talles sin combinación activa quedan deshabilitados y la cantidad debe ser un entero positivo seguro. La ficha mantiene el precio unitario de $25.000 y el pack de $60.000, $20.000 por unidad y $15.000 de ahorro. La foto DTF compartida se identifica como referencia de terminación. Se excluyeron los límites de cantidad y el carrito persistente del código demo de V13.
- **Archivos** Se crearon `src/components/ui/MediaDialog.{tsx,scss}` y, dentro de `src/features/products/`, `ProductPage.{tsx,scss}`, `ProductPage.test.tsx`, `ProductGallery.tsx`, `ProductPurchase.tsx`, `ProductSizeGuide.tsx` y `purchaseSelection.ts`. Se retiró `ProductPlaceholderPage.tsx`. Se actualizaron la ruta, `StoreLayout.tsx`, los modelos, fixtures, consulta y prueba de navegación del catálogo, este registro, el roadmap y las especificaciones UI/UX.
- **Verificaciones** Pasaron `npm run lint`, `npm run typecheck`, `npm test` (26 pruebas), `npm run build` y `npm run format:check`. Se corrigió la prueba que esperaba la ficha provisional y se verificó de nuevo la suite.
- **Navegador y comparación** Chrome 158 headless a 360, 768, 1024 y 1440 px. Se comprobó distribución, legibilidad, foto sin deformación, selectores, cantidad, validación, foco visible, cierre con Escape y retorno del foco en los dos diálogos. Sin desbordamiento horizontal ni errores de consola en esos recorridos. La caja de la foto principal coincide con V13 en los cuatro anchos. Las diferencias visibles son el talle deshabilitado, la cantidad editable, el precio por unidad del pack y la aclaración de disponibilidad simulada. Las cuatro comparativas están en `test-results/f1.4.1/`, fuera de Git.
- **Pendientes** El pack mantiene su destino provisional para F1.4.2. El consumidor de carrito y su persistencia corresponden a F1.4.3. Los datos de stock siguen siendo de muestra y la comprobación de navegador se hizo con anchos emulados.
- **Próxima tarea** F1.4.2, pendiente de autorización.

### Ajuste visual de la galería

- Las fotos de color miden 224 × 195 px o 225 × 195 px y el detalle mide 560 × 384 px. La caja forzada a 4:5 o cuadrada, con `object-fit: contain`, dejaba franjas de fondo. Se retiraron esas proporciones fijas en `ProductPage.scss`. La foto usa ancho completo y altura automática, reservada por sus atributos de ancho y alto. El contenedor se ajusta a la imagen y mantiene «Ampliar» superpuesto. El cambio de altura entre fotos de distintas proporciones es inherente al encuadre sin recorte.
- Pasaron lint, typecheck, build, format:check y 26 pruebas. En Chrome headless a 360, 768, 1024 y 1440 px se midieron los cuatro colores y el detalle sin franjas, deformación ni desbordamiento. Entre colores la diferencia de altura fue inferior a 3 px. Se comprobó la ampliación, Escape y la restauración de foco. Las capturas completas quedaron en `test-results/f1.4.1-gallery/`, fuera de Git.
