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

| Comando                   | Uso                                                  |
| ------------------------- | ---------------------------------------------------- |
| `npm run lint`            | Ejecutar ESLint.                                     |
| `npm run typecheck`       | Verificar tipos de TypeScript.                       |
| `npm test`                | Ejecutar Vitest y Testing Library una vez.           |
| `npm run test:watch`      | Ejecutar las pruebas al guardar cambios.             |
| `npm run test:e2e`        | Ejecutar Playwright en Chromium desktop y mobile.    |
| `npm run test:e2e:report` | Abrir el último reporte HTML de Playwright.          |
| `npm run format:check`    | Comprobar el formato con Prettier.                   |
| `npm run format`          | Aplicar el formato al código y a la configuración.   |
| `npm run build`           | Verificar tipos y generar la compilación en `dist/`. |
| `npm run preview`         | Servir localmente la compilación de `dist/`.         |

Consultá `AGENTS.md` y `docs/11-development-roadmap.md` antes de iniciar una tarea.

## Pruebas end-to-end

```sh
npm ci
npx playwright install chromium --only-shell
npm run test:e2e
```

En Linux, si faltan bibliotecas del sistema, usá `npx playwright install --with-deps chromium --only-shell`. GitHub Actions ejecuta ese comando. Playwright inicia y detiene Vite en `127.0.0.1:4175`. El puerto debe estar libre.

Los perfiles `desktop` y `mobile` usan Chromium. Para ejecutar uno solo, usá `npm run test:e2e -- --project=mobile` o `--project=desktop`. Cada prueba usa un contexto nuevo, datos de muestra y solicitudes limitadas al servidor local. Los reportes HTML quedan en `playwright-report/`. Las trazas y capturas ante fallos quedan en `test-results/e2e/`. Ambos directorios están excluidos de Git.

## Supabase local

Para F2.1.2 se usa Docker Desktop con motor de contenedores Linux y, en Windows, backend WSL 2. El proyecto fija Supabase CLI **3.5.0** como dependencia de desarrollo y PostgreSQL **17** en `supabase/config.jsonc`. La imagen descargada durante el Paso A ejecuta PostgreSQL **17.12**. Abrí Docker Desktop antes de iniciar los servicios. El primer arranque descarga imágenes y necesita espacio tanto en la unidad del VHDX de Docker como en la unidad de sistema de Windows. En la máquina de desarrollo de SEÚL el VHDX de datos está en `D:\docker\DockerDesktopWSL`.

En Docker Desktop, usá **Localhost by default** en la configuración de publicación de puertos. Verificá que la red `seul-local` exista y que los puertos publicados escuchen exclusivamente en `127.0.0.1` o `::1`. En Windows, contrastá `docker port supabase_db_seul-store-local` con `Get-NetTCPConnection -State Listen -LocalPort 54322`. [Redes en Docker Desktop](https://docs.docker.com/desktop/features/networking/#how-exposed-ports-work)

```powershell
npm ci
docker version
docker compose version
# Solo si la red aún no existe.
docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 seul-local
npm run supabase:start:sql
docker port supabase_db_seul-store-local
npx --no-install supabase db query --read-only "SELECT version();"
npm run supabase:stop
```

| Servicio        | Dirección local prevista |
| --------------- | ------------------------ |
| API             | `http://127.0.0.1:54321` |
| PostgreSQL      | `127.0.0.1:54322`        |
| Supabase Studio | `http://127.0.0.1:54323` |
| Mailpit         | `http://127.0.0.1:54324` |
| Analítica       | `http://127.0.0.1:54327` |

El perfil aprobado para F2.1 ejecuta únicamente PostgreSQL. `supabase:start:sql` usa el CLI local con `npx --no-install supabase db start --network-id seul-local`. El perfil de integración queda para fases posteriores, con Studio, API y demás servicios, inicialmente sin Vector ni Logflare. El diagnóstico de Vector sigue pendiente.

Las migraciones iniciales están en `supabase/migrations/`. Con PostgreSQL local sano y publicado solo en loopback, `npx --no-install supabase migration up` aplica las pendientes al destino local predeterminado del CLI 3.5.0. Antes de aplicarlas, comprobá que no hay vinculación remota y que el destino responde en `127.0.0.1:54322`. Las reconstrucciones limpias se reservan a la base local desechable verificada, con el CLI sin argumentos de conexión remota y sin ejecutar seeds. El bloque inicial y sus invariantes diferidos figuran en `docs/05-database-model.md`.

La base sombra reserva el puerto 54320 para operaciones del CLI. El puerto 8083 corresponde al inspector de Edge en la configuración. Los scripts existentes son `supabase:start` para el stack completo, `supabase:status` para el estado y `supabase:stop` para detenerlo conservando su almacenamiento. Durante F2.1 se usará el perfil SQL. `supabase init` ya se ejecutó y los seeds quedan desactivados hasta F2.1.3.

- Si el CLI informa que no puede conectar a Docker, confirmá el motor Linux y que `docker version` muestre el servidor. Si la red `seul-local` ya existe, inspeccioná que su opción `com.docker.network.bridge.host_binding_ipv4` sea `127.0.0.1` antes de iniciar.
- Si falla el arranque, revisá los puertos en uso, el acceso a registros de contenedores, la memoria disponible y el disco de Docker. Consultá el estado con `docker ps -a` y los logs del contenedor afectado. Conservá los health checks activos.
- El stack está destinado al desarrollo local. La publicación efectiva debe quedar en `127.0.0.1` o `::1`, con un mínimo de 5 GiB libres en C: durante la prueba de PostgreSQL. El comando de estado puede mostrar credenciales locales. Evitá copiarlas a documentación, logs, commits o variables del frontend.

[Guía oficial de Supabase local](https://supabase.com/docs/guides/local-development) · [Docker Desktop con WSL 2](https://docs.docker.com/desktop/features/wsl/).

## Referencias

- `docs/` contiene las especificaciones versionadas.
- `prototypes/SEUL_Prototipo_V13.html` se puede abrir en el navegador. Agregá `#admin` para ver la administración simulada.
- `assets/` contiene los recursos provisionales y originales.

No utilizar el prototipo para ventas reales. No hay credenciales ni integraciones productivas configuradas.
