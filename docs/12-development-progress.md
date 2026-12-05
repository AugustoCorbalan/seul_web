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
