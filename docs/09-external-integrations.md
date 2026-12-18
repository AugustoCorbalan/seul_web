# Integraciones externas

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

## Mercado Pago
Proveedor único, flujo propuesto Checkout Pro. Backend crea preferencia con totales validados, referencia de pedido, URLs de retorno y webhook. El navegador redirige a proveedor y regresa a confirmación; estado real proviene de consulta autenticada y webhook. Guardar IDs, estados y eventos; conciliar notificaciones perdidas y reembolsos. Probar sandbox/test y escenarios aprobado/pendiente/rechazado/duplicado/tardío. Verificar documentación vigente antes de programar firma, endpoints y requisitos de cuenta. No aceptar transferencias directas fuera del proveedor.

## Correo Argentino
Adaptador ShippingProvider con quote, createShipment, getLabel, track, cancel cuando esté soportado. Cotizar desde CP origen, destino, dimensiones/peso de embalaje y servicio habilitado. Persistir cotización y vencimiento; mostrar costo y plazo si disponible. Si API de cotización no está habilitada, configurar tarifas manuales explícitas y generar etiqueta/seguimiento por flujo disponible. No garantizar endpoints ni capacidades sin credenciales y contrato. No utilizar $6.500 del demo como tarifa real. Retiro independiente, sin costo, en Gimnasio Titán.

## Email transaccional
Proveedor por elegir; dominio verificado, SPF/DKIM/DMARC según proveedor. Cola persistente, plantillas SEÚL, reintentos con backoff, registro de resultados e idempotencia por evento. Enlaces seguros para seguimiento y posventa. No enviar PII innecesaria ni datos de tarjeta.

La gestión de una solicitud de posventa usa correo externo. El panel abre Gmail con destinatario y asunto codificados a partir del pedido histórico. Este flujo mantiene el intercambio fuera de SEÚL y no usa API, OAuth ni persistencia de conversaciones. Los reembolsos de esta etapa se gestionan externamente en Mercado Pago. Una declaración administrativa solo documenta la gestión y la conciliación futura verifica el estado financiero.

## Configuración y pruebas

Para multimedia, Cloudinary Free es el proveedor previsto del catálogo. El adaptador simulado será el predeterminado en desarrollo y CI. La carga directa requiere firma emitida por Edge y confirmación del backend. Supabase Storage queda diferido para futuros documentos privados. Los límites, créditos, originales restringidos, publicación y reconciliación se detallan en el [plan técnico F2.2](14-f2.2-technical-plan.md#cloudinary-y-ciclo-de-vida-multimedia).

Separar ambientes y credenciales; timeout/reintentos solo de operaciones seguras o idempotentes. Manejar caídas sin confirmar acciones no verificadas. Logs con correlation ID. Documentar contratos reales, costos, cuotas y límites tras alta de cuentas. Esta documentación define arquitectura, no verifica precios ni disponibilidad actuales de APIs.
