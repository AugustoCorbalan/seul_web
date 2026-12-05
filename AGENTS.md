# SEÚL — Instrucciones de trabajo para agentes

## Contexto obligatorio
Leer `docs/00-overview.md`, `docs/04-software-architecture.md`, `docs/10-implementation-plan.md`, `docs/11-development-roadmap.md` y `docs/12-development-progress.md` antes de trabajar. Consultar los documentos específicos del módulo y el prototipo `prototypes/SEUL_Prototipo_V13.html` antes de implementar interfaces. El prototipo define la referencia visual y funcional, no la lógica productiva. Si hay contradicciones, registrar el conflicto y pedir decisión antes de cambiar reglas comerciales. No asumir que datos de demo son reales.

## Restricciones
- Una SPA React + TypeScript + Vite, StoreLayout y AdminLayout separados. React Router, TanStack Query, Sass, React Hook Form y Zod. Sin Redux inicialmente.
- Respetar identidad aprobada, logo original, Montserrat provisional, colores, fotografías, layout responsive. No rediseñar sin autorización. Seguimiento accesible desde navbar, mobile y footer; guía de talles fuera del navbar.
- Compra invitado; admin autenticado. Mercado Pago único proveedor de pago; Correo Argentino y retiro gratuito en Gimnasio Titán, Prudencio Bustos 257, X5186 Alta Gracia, Córdoba.
- Remera regular fit, 100% algodón, 100% argentina, estampado DTF y etiqueta cosida. $25.000 individual; $60.000 pack de tres. Variantes sin duplicar entidades de producto. Reglas comerciales según docs; condiciones pendientes no deben inventarse.
- PostgreSQL/Supabase como fuente de verdad. Nunca confiar en precios, stock o roles del navegador. RLS, autorización servidor, transacciones, reservas e idempotencia según especificación. No exponer claves privadas ni incluir secretos en Git. No efectuar cobros ni deploys reales sin autorización.
- Implementar solo la tarea asignada; mantener cambios existentes, evitar refactors ajenos y no sobrescribir trabajo del usuario. No copiar el JavaScript de demo como lógica definitiva.

## Flujo de trabajo
1. Inspeccionar árbol, estado Git y archivos relevantes; definir plan y criterios de aceptación de la tarea.
2. Implementar cambios pequeños, componentes reutilizables, tipado explícito y estados loading/error/empty cuando correspondan.
3. Ejecutar lint, typecheck, build y pruebas pertinentes. Para UI, verificar navegador en desktop y mobile (360, 768 y 1440 px), foco teclado y ausencia de overflow. Comparar capturas con V13. No afirmar pruebas que no se ejecutaron.
4. Actualizar docs/12-development-progress.md con tarea, archivos, comandos/resultados, pendientes y decisiones. No marcar tareas terminadas si fallan criterios.
5. Informar cambios, verificaciones, riesgos y siguiente tarea. No hacer commit/push/deploy sin instrucción explícita.

## Recursos
`assets/README.md` explica archivos y procedencia. Las imágenes editoriales extraídas del prototipo son provisionales, no fotos definitivas de producto. No modificar originales. Optimizar y publicar solo recursos necesarios.
