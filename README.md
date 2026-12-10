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

El perfil aprobado para F2.1 ejecuta únicamente PostgreSQL. `supabase:start:sql` usa el CLI local con `npx --no-install supabase db start --network-id seul-local`. Los perfiles reducidos de Auth, API y Edge están propuestos en el [plan técnico de F2.2](docs/14-f2.2-technical-plan.md). Studio, Storage, Vector y Logflare quedan diferidos para ese trabajo.

Las migraciones iniciales están en `supabase/migrations/`. Verificá que PostgreSQL local esté sano y publicado solo en loopback antes de ejecutar estos comandos.

| Comando                          | Operación local                                                |
| -------------------------------- | -------------------------------------------------------------- |
| `npm run supabase:migrate:local` | Aplica migraciones pendientes.                                 |
| `npm run supabase:reset:local`   | **Borra y reconstruye la base de desarrollo** y carga el seed. |
| `npm run supabase:test:db`       | Ejecuta la suite pgTAP en la base ya reconstruida con seed.    |

Usá el reset únicamente sobre la base local desechable desde una copia sin vinculación remota. Los scripts rechazan argumentos extra y el marcador de proyecto vinculado. Para repetir la suite, iniciá `npm run supabase:start:sql`, ejecutá el reset y las pruebas, y detené la base con `npm run supabase:stop`.

`supabase/config.jsonc` carga `supabase/seed.sql` durante el reset. El seed incluye una Remera Essential de $25.000 ARS, sus 20 combinaciones de color y talle, inventario de muestra con movimientos de apertura, y un pack inactivo de tres unidades por $60.000 ARS. Las mediciones son sintéticas. Los recursos son referencias a archivos del repositorio, sin crear buckets ni subir archivos. UUID, claves comerciales, fechas de negocio, precios y cantidades son deterministas. Los timestamps de creación, actualización e historial se generan al reconstruir. El seed requiere una base vacía de datos de dominio y falla ante duplicados.

La suite de `supabase/tests/` comprueba esquema, catálogo, multimedia, inventario, configuración, promociones, seguridad e integridad de datos. Cada archivo usa una transacción con rollback. Las pruebas de aplicación comercial de descuentos y de concurrencia de reservas quedan para F4.1 y F4.2. El bloque inicial y los invariantes diferidos figuran en `docs/05-database-model.md`.

### Verificaciones en GitHub Actions

El workflow CI ejecuta dos jobs independientes en runners Ubuntu con Node 24 y `npm ci`. `verify` ejecuta lint, typecheck, Vitest, build, formato y Playwright. `database` verifica Supabase CLI 3.5.0, Docker y los recursos del runner. Crea el bridge `seul-local` con publicación predeterminada en `127.0.0.1` mediante Docker Engine. El ajuste de Docker Desktop usado en Windows no interviene en Ubuntu.

El job SQL ejecuta `npm run supabase:start:sql`, comprueba salud, puertos y conectividad en loopback, y ejecuta `npm run supabase:reset:local` para aplicar las migraciones y cargar el seed en la base desechable. Vuelve a comprobar el aislamiento antes de `npm run supabase:test:db`. Se cachean descargas de npm, sin reutilizar datos de PostgreSQL. El job tiene un límite de 15 minutos. Los fallos se reflejan en el resultado del job, los diagnósticos de Docker muestran solo nombres, estados y puertos, y se ejecuta `npm run supabase:stop` aun si falla un paso después del intento de arranque.

F2.1 está integrada en `main`. Para cambios posteriores deben pasar ambos jobs. F2.2.0 documenta los perfiles futuros, el acceso administrativo, Cloudinary y los modos de datos. El frontend desplegado sigue como demo hasta autorizar el backend comercial. Vercel Preview utilizará datos sintéticos y permanecerá separado de producción.

La base sombra reserva el puerto 54320 para operaciones del CLI. El puerto 8083 corresponde al inspector de Edge en la configuración. También existen `supabase:start` para el stack completo, `supabase:status` para el estado y `supabase:stop` para detenerlo conservando su almacenamiento. Durante F2.1 se usa el perfil SQL.

- Si el CLI informa que no puede conectar a Docker, confirmá el motor Linux y que `docker version` muestre el servidor. Si la red `seul-local` ya existe, inspeccioná que su opción `com.docker.network.bridge.host_binding_ipv4` sea `127.0.0.1` antes de iniciar.
- Si falla el arranque, revisá los puertos en uso, el acceso a registros de contenedores, la memoria disponible y el disco de Docker. Consultá el estado con `docker ps -a` y los logs del contenedor afectado. Conservá los health checks activos.
- El stack está destinado al desarrollo local. La publicación efectiva debe quedar en `127.0.0.1` o `::1`, con un mínimo de 5 GiB libres en C: durante la prueba de PostgreSQL. El comando de estado puede mostrar credenciales locales. Evitá copiarlas a documentación, logs, commits o variables del frontend.

[Guía oficial de Supabase local](https://supabase.com/docs/guides/local-development) · [Docker Desktop con WSL 2](https://docs.docker.com/desktop/features/wsl/).

## Referencias

- `docs/` contiene las especificaciones versionadas.
- `prototypes/SEUL_Prototipo_V13.html` se puede abrir en el navegador. Agregá `#admin` para ver la administración simulada.
- `assets/` contiene los recursos provisionales y originales.

No utilizar el prototipo para ventas reales. No hay credenciales ni integraciones productivas configuradas.
