# Seguridad, autenticación y RLS

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Matriz de acceso
| Recurso | Anónimo / invitado | Admin activo | Servicio backend |
|---|---|---|---|
| Catálogo publicado e imágenes públicas | SELECT limitado | gestión autorizada | gestión |
| Inventario | solo disponibilidad derivada | lectura; cambios vía RPC | transacciones |
| Clientes y pedidos | sin acceso directo; Edge con token | lectura y acciones autorizadas | gestión |
| Pagos, eventos, tokens, reservas | sin acceso directo | lectura mínima necesaria; acciones controladas | gestión |
| Promociones | solo beneficios públicos vigentes | gestión | cálculo y redenciones |
| Configuración | vista de campos públicos | gestión | gestión |
| Solicitudes de posventa | Solo por Edge con token verificable del mismo pedido y proyección pública de estado | Detalle, apertura y resolución con permisos explícitos | Operaciones autorizadas |
| Notificaciones a clientes | Sin acceso directo | Lectura mínima autorizada | Cola privada |
| Notificaciones administrativas y lecturas | Sin acceso | Solo eventos autorizados y estado propio de lectura | Emisión idempotente |
| admin_members | sin acceso | lectura propia o gestión restringida | alta/baja autorizada |

Activar RLS en tablas expuestas; negar por defecto. No exponer PII por views, joins o RPC. Vistas públicas security_invoker o funciones cuidadosamente limitadas. Ejemplo conceptual: policy SELECT products USING (status='published'); complementar variantes con pertenencia a producto publicado y estado activo. No exponer precios internos, stock reservado ni campos privados; usar proyecciones específicas. La condición admin debe comprobar membresía activa en servidor, no metadata editable por usuario. Si se usa SECURITY DEFINER, fijar search_path, calificar nombres y revocar EXECUTE a roles no autorizados.

## Autenticación y secretos
Supabase Auth solo admin; provisionamiento controlado, MFA recomendable. Route guard es UX, no seguridad. JWT validado en backend y RLS; revisar expiración y revocación. Service role, API tokens de Mercado Pago/Correo y credenciales email solo secretos servidor, nunca VITE_*. Bucket público solo imágenes de catálogo; etiquetas y documentos en bucket privado con URLs firmadas.

## Invitados y webhooks
Tokens aleatorios de alta entropía (propuesta 32 bytes), almacenar hash, expiración y revocación. Enviar por correo, evitar logs y referrers; verificar token en cada lectura. Número de pedido + email no autentican por sí solos; responder genéricamente y limitar intentos. Webhooks: validar firma según documentación oficial vigente, consultar recurso remoto, verificar orden/importes/moneda/identidad comercio, deduplicar e impedir regresiones de estado. No confiar en parámetros de retorno.

## Hardening y pruebas
Validación server-side, consultas parametrizadas, escaping, CSP compatible, CORS restringido cuando corresponda, HTTPS, límites de tamaño/tipo de archivos e inspección de imágenes. Evitar HTML arbitrario de admin. Tests RLS con anon/admin/inactivo, acceso cruzado entre pedidos, replay de webhook, concurrentes, tokens expirados, PII en logs. El prototipo V13 carece de estas garantías y no debe alojarse como tienda operativa.

Desde la creación de las tablas iniciales, revocar permisos por defecto en esquemas privados y activar RLS con denegación por defecto en cualquier tabla accesible por la API. Abrir solo proyecciones aprobadas tras probar los roles. Cubrir tablas, columnas, vistas, funciones y Storage. En posventa, la respuesta de invitado excluye notas internas, deliberaciones, información financiera privada y destinos de notificación. El enlace Gmail se construye únicamente desde el detalle admin autorizado, con destinatario histórico validado y codificado, y sin token ni comentarios internos en la URL.

El Paso B ubica las 16 tablas del dominio en `seul`, fuera de `api.schemas`. Todas activan RLS sin políticas ni permisos directos para PUBLIC, anon, authenticated o service_role. Las funciones de trigger usan SECURITY INVOKER y revocación explícita de EXECUTE. La vista de precios también usa SECURITY INVOKER. Para el rol que ejecuta las migraciones se cierran los defaults de tablas y secuencias de `seul` y se revoca el EXECUTE global predeterminado sobre nuevas funciones de ese propietario. PostgreSQL no permite quitar el EXECUTE global implícito con una revocación limitada al esquema. Para nuevas funciones públicas autorizadas, otorgar EXECUTE explícitamente. PostgreSQL conserva los privilegios propios del dueño y superusuario para administración y migraciones.

La prueba del Paso B confirmó que el default global de `postgres` elimina el EXECUTE implícito de PUBLIC para nuevas funciones, incluidas las de `public`. Los defaults específicos de `public` en el stack local conservan los grants de Supabase para anon, authenticated y service_role. Una función de prueba creada en `seul` quedó cerrada a los tres roles. Antes de incorporar RPC en un esquema expuesto, revisar o revocar esos grants específicos y probar los permisos efectivos de cada función. La prueba se ejecutó con rollback.

En desarrollo, usar el script documentado con una red Docker propia y comprobar los enlaces publicados del motor. Cada publicación debe quedar en `127.0.0.1` o `::1`. Si el motor muestra `0.0.0.0` o `[::]`, detener el proyecto. El primer arranque en Windows mostró que las URLs locales del CLI y la opción de la red bridge pueden diferir de la publicación efectiva. Los archivos de estado local y los dotenv quedan fuera de Git. Este entorno usa credenciales locales y se mantiene separado de los proyectos remotos. [Seguridad del stack de desarrollo](https://supabase.com/docs/guides/local-development)
