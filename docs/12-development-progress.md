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
