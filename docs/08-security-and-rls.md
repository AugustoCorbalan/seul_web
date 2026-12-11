# Seguridad, autenticación y RLS

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Matriz de acceso

La matriz de roles, la reautenticación reforzada y los límites por fase se especifican en el [plan técnico F2.2](14-f2.2-technical-plan.md#matriz-de-permisos). La tabla siguiente describe fronteras generales por recurso.
| Recurso | Anónimo / invitado | Admin activo | Servicio backend |
|---|---|---|---|
| Catálogo publicado e imágenes públicas | DTO autorizados vía `api` | consulta y gestión según rol | gestión |
| Inventario | solo disponibilidad derivada | lectura; cambios vía RPC | transacciones |
| Clientes y pedidos | sin acceso directo; Edge con token | lectura y acciones autorizadas | gestión |
| Pagos, eventos, tokens, reservas | sin acceso directo | lectura mínima necesaria; acciones controladas | gestión |
| Promociones | solo beneficios públicos vigentes | gestión | cálculo y redenciones |
| Configuración | DTO de campos públicos autorizados | gestión exclusiva de owner | gestión |
| Solicitudes de posventa | Solo por Edge con token verificable del mismo pedido y proyección pública de estado | Detalle, apertura y resolución con permisos explícitos | Operaciones autorizadas |
| Notificaciones a clientes | Sin acceso directo | Lectura mínima autorizada | Cola privada |
| Notificaciones administrativas y lecturas | Sin acceso | Solo eventos autorizados y estado propio de lectura | Emisión idempotente |
| admin_members | sin acceso | lectura propia o gestión restringida | alta/baja autorizada |

Mantener `seul` privado y aplicar denegación por defecto, RLS y grants explícitos en `api`. Los contratos públicos filtran publicaciones y campos permitidos. Las vistas security_invoker requieren permisos subyacentes. Las funciones SECURITY DEFINER justificadas usan propietario de mínimo privilegio, search_path fijado y referencias calificadas. Para cada operación administrativa el backend verifica identidad, membresía vigente, rol y MFA.

PostgREST local permite únicamente el esquema `api`, sin esquemas adicionales en su `search_path`. El propietario de `api` es el usuario de migraciones `postgres`. `anon` y `authenticated` reciben `USAGE`, sin `CREATE` ni privilegios automáticos sobre objetos. `PUBLIC` y `service_role` carecen de acceso al esquema. Las ACL internas de Supabase se mantienen. [Frontera de API](14-f2.2-technical-plan.md#api-permisos-y-frontera-edge)

Los cuatro RPC de catálogo usan un propietario dedicado `seul_catalog_reader` sin login, sin bypass de RLS y sin CREATE en `api`. Sus permisos son SELECT por columna o sobre proyecciones internas y EXECUTE sobre dos helpers de lectura. No recibe acceso a membresías ni a operaciones administrativas. Los RPC fijan `search_path=pg_catalog`, califican los objetos privados y publican campos enumerados. El navegador conserva acceso solo por EXECUTE de cada RPC.

## Autenticación y secretos
Supabase Auth se reserva al personal administrativo invitado. TOTP es obligatorio y las operaciones sensibles requieren verificación reforzada de hasta diez minutos vinculada a usuario y sesión. El guard de ruta comunica el estado al usuario y la autorización efectiva se verifica en servidor. Las credenciales privilegiadas, secretos de Cloudinary, Mercado Pago, Correo y email quedan en servidor. Supabase Storage queda diferido para archivos privados. El catálogo usa el modelo de originales restringidos y publicación autorizada propuesto en el [plan técnico](14-f2.2-technical-plan.md#cloudinary-y-ciclo-de-vida-multimedia).

F2.2.2 A añade `admin_members` y `admin_audit_events` a `seul`, con RLS sin políticas, revocación explícita de grants y funciones de trigger invocadoras. La identidad Auth se vincula de forma restrictiva y el historial de auditoría rechaza cambios y borrados. El Paso B protege la gestión interna mediante un bloqueo transaccional antes de comprobar el actor y el conjunto de owners. Las funciones del ciclo de vida son invocadoras y revocan EXECUTE para PUBLIC, anon, authenticated y service_role. La comprobación efectiva del corte de sesiones, MFA y reautenticación corresponde al Paso C. [Frontera administrativa](14-f2.2-technical-plan.md#paso-b--ciclo-de-vida-interno)

Cancelar una invitación invalida su prueba de incorporación en SEÚL y conserva su UUID en auditoría. La limpieza posterior borra solo identidades Auth de procedencia exclusiva demostrable bajo bloqueo, junto con sus sesiones y tokens por las cascadas de Auth. Las cuentas con vínculos o evidencia incierta conservan sus sesiones. Los JWT ya emitidos siguen sujetos a expiración y a la verificación de la sesión original que aplica la frontera privada del Paso C. El trigger de aprovisionamiento usa `SECURITY DEFINER` solo para leer la intención privada desde el INSERT de Auth, con `search_path` fijo y EXECUTE revocado a los roles HTTP.

El Paso C delega en GoTrue la verificación criptográfica del JWT y revalida las operaciones sensibles bajo el bloqueo del ciclo de vida. La recencia proviene del AMR de TOTP firmado, con un máximo de diez minutos. La recuperación mantiene la afiliación y el rol, corta sesiones y suspende la autorización hasta verificar TOTP nuevo. El trabajador de infraestructura reconcilia factores usando identificadores del proveedor autorizados por la recuperación persistida. [Especificación y pruebas de F2.2](14-f2.2-technical-plan.md)

La auditoría del Paso D reforzó la frontera privada. La expiración del JWT se verifica al adquirir el bloqueo y antes de devolver el resultado de una mutación. La finalización de recuperación requiere una sesión posterior al corte y un TOTP de la generación nueva. El evento de inicio identifica esa generación aunque la membresía cambie de estado. Los reenvíos auditan la rotación del comprobante sin registrar el secreto, su hash ni el correo. Los reintentos con el mismo comprobante conservan su vencimiento. [Correcciones del Paso D](14-f2.2-technical-plan.md#paso-d--auditoría-de-la-frontera-administrativa)

## Invitados y webhooks
Tokens aleatorios de alta entropía (propuesta 32 bytes), almacenar hash, expiración y revocación. Enviar por correo, evitar logs y referrers; verificar token en cada lectura. Número de pedido + email no autentican por sí solos; responder genéricamente y limitar intentos. Webhooks: validar firma según documentación oficial vigente, consultar recurso remoto, verificar orden/importes/moneda/identidad comercio, deduplicar e impedir regresiones de estado. No confiar en parámetros de retorno.

## Hardening y pruebas

La [política aprobada de rate limiting](14-f2.2-technical-plan.md#disponibilidad-pública-y-límites-iniciales) aplica los límites nativos de Supabase Auth para inicio de sesión, recuperación de contraseña y verificación MFA. Ajustar prudentemente los parámetros configurables y preservar la renovación automática de sesiones. La integración de Turnstile corresponde a F2.2.5 para inicio de sesión y recuperación de contraseña. La configuración remota y la validación efectiva se difieren a la preparación de producción. Se descarta un gateway de autenticación propio y contadores de Auth eludibles mediante rutas directas.

Se conservan los límites personalizados de cotización, checkout, seguimiento, recuperación de seguimiento, posventa y cargas multimedia. Se mantienen las garantías de MFA, autorización, revocación, reautenticación y auditoría. La recuperación MFA y el alcance de la reautenticación se detallan en [identidad, invitaciones y reautenticación](14-f2.2-technical-plan.md#identidad-invitaciones-y-reautenticación).
Validación server-side, consultas parametrizadas, escaping, CSP compatible, CORS restringido cuando corresponda, HTTPS, límites de tamaño/tipo de archivos e inspección de imágenes. Evitar HTML arbitrario de admin. Tests RLS con anon/admin/inactivo, acceso cruzado entre pedidos, replay de webhook, concurrentes, tokens expirados, PII en logs. El prototipo V13 carece de estas garantías y no debe alojarse como tienda operativa.

Desde la creación de las tablas iniciales, revocar permisos por defecto en esquemas privados y activar RLS con denegación por defecto en cualquier tabla accesible por la API. Abrir solo proyecciones aprobadas tras probar los roles. Cubrir tablas, columnas, vistas, funciones y Storage. En posventa, la respuesta de invitado excluye notas internas, deliberaciones, información financiera privada y destinos de notificación. El enlace Gmail se construye únicamente desde el detalle admin autorizado, con destinatario histórico validado y codificado, y sin token ni comentarios internos en la URL.

El Paso B ubica las 16 tablas del dominio en `seul`, fuera de `api.schemas`. Todas activan RLS sin políticas ni permisos directos para PUBLIC, anon, authenticated o service_role. Las funciones de trigger usan SECURITY INVOKER y revocación explícita de EXECUTE. La vista de precios también usa SECURITY INVOKER. Para el rol que ejecuta las migraciones se cierran los defaults de tablas y secuencias de `seul` y se revoca el EXECUTE global predeterminado sobre nuevas funciones de ese propietario. PostgreSQL no permite quitar el EXECUTE global implícito con una revocación limitada al esquema. Para nuevas funciones públicas autorizadas, otorgar EXECUTE explícitamente. PostgreSQL conserva los privilegios propios del dueño y superusuario para administración y migraciones.

La prueba del Paso B confirmó que el default global de `postgres` elimina el EXECUTE implícito de PUBLIC para nuevas funciones, incluidas las de `public`. Los defaults específicos de `public` en el stack local conservan los grants de Supabase para anon, authenticated y service_role. Una función de prueba creada en `seul` quedó cerrada a los tres roles. Antes de incorporar RPC en un esquema expuesto, revisar o revocar esos grants específicos y probar los permisos efectivos de cada función. La prueba se ejecutó con rollback.

En desarrollo, usar el script documentado con una red Docker propia y comprobar los enlaces publicados del motor. Cada publicación debe quedar en `127.0.0.1` o `::1`. Si el motor muestra `0.0.0.0` o `[::]`, detener el proyecto. El primer arranque en Windows mostró que las URLs locales del CLI y la opción de la red bridge pueden diferir de la publicación efectiva. Los archivos de estado local y los dotenv quedan fuera de Git. Este entorno usa credenciales locales y se mantiene separado de los proyectos remotos. [Seguridad del stack de desarrollo](https://supabase.com/docs/guides/local-development)
