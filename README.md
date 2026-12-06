# SEÚL Store

Tienda online de indumentaria masculina y panel administrativo en una única aplicación. El repositorio incluye la base ejecutable de React, TypeScript y Vite junto con la documentación, el prototipo aprobado y los recursos gráficos.

## Inicio

Requisitos de desarrollo — Node.js 22.13 o posterior dentro de la rama 22, o Node.js 24 o posterior, y npm 10 o posterior.

```sh
npm ci
npm run dev
```

Abrí la URL que indique Vite. Usá `npm install` al agregar o actualizar dependencias.

## Navegación de desarrollo


La Home está en `/` y el catálogo en `/shop`. La lupa abre el modal de búsqueda y los resultados se muestran en el catálogo. La ficha y el pack alimentan el carrito compartido en `/cart`. El checkout en `/checkout` simula la compra de invitado y usa combinaciones y stock de muestra.

El panel administrativo en `/admin` está en modo demostración, sin autenticación real ni datos sensibles.

La fuente Montserrat se sirve desde el paquete local. La navegación y el logo están disponibles sin solicitudes a Google Fonts.

## Verificaciones y compilación

| Comando                | Uso                                                  |
| ---------------------- | ---------------------------------------------------- |
| `npm run lint`         | Ejecutar ESLint.                                     |
| `npm run typecheck`    | Verificar tipos de TypeScript.                       |
| `npm test`             | Ejecutar Vitest y Testing Library una vez.           |
| `npm run test:watch`   | Ejecutar las pruebas al guardar cambios.             |
| `npm run format:check` | Comprobar el formato con Prettier.                   |
| `npm run format`       | Aplicar el formato al código y a la configuración.   |
| `npm run build`        | Verificar tipos y generar la compilación en `dist/`. |
| `npm run preview`      | Servir localmente la compilación de `dist/`.         |

Consultá `AGENTS.md` y `docs/11-development-roadmap.md` antes de iniciar una tarea.

## Referencias

- `docs/` contiene las especificaciones versionadas.
- `prototypes/SEUL_Prototipo_V13.html` se puede abrir en el navegador. Agregá `#admin` para ver la administración simulada.
- `assets/` contiene los recursos provisionales y originales.

No utilizar el prototipo para ventas reales. No hay credenciales ni integraciones productivas configuradas.
