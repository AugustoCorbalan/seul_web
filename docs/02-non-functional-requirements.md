# Requerimientos no funcionales

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

| ID | Requisito | Verificación propuesta |
|---|---|---|
| RNF-01 | Responsive mobile-first | Probar 360, 390, 768, 1024 y 1440 px; sin desbordes ni scroll horizontal global. |
| RNF-02 | Accesibilidad | Objetivo WCAG 2.2 AA; navegación teclado, foco visible, labels, alt, contraste, estados anunciados. |
| RNF-03 | Rendimiento | Imágenes responsive WebP/AVIF, lazy load fuera del hero, reservar dimensiones; objetivos LCP ≤2,5 s, INP ≤200 ms, CLS ≤0,1 en percentil 75, sujetos a medición. |
| RNF-04 | Seguridad | RLS, secretos solo servidor, validación de entradas, mínimo privilegio, rate limiting. |
| RNF-05 | Integridad | Operaciones monetarias enteras, transacciones de inventario, idempotencia de pagos y reservas. |
| RNF-06 | SEO | Slugs, título/descripción, canonical, Open Graph, sitemap y estrategia de indexación para SPA; admin no indexable. |
| RNF-07 | Observabilidad | Logs estructurados sin PII innecesaria; correlación de pedido y eventos; alertas de integraciones. |
| RNF-08 | Recuperación | Definir backups, restauración probada, RPO/RTO antes del lanzamiento. |
| RNF-09 | Mantenibilidad | TypeScript estricto, migraciones versionadas, pruebas, CI y módulos por dominio. |
| RNF-10 | Privacidad | Minimización de datos, retención definida, acceso administrativo restringido y analítica sin datos sensibles. |

Los objetivos numéricos son recomendaciones técnicas, no compromisos comerciales. Verificar límites, disponibilidad y backups del plan Supabase elegido antes de producción.
