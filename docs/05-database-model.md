# Modelo relacional propuesto

**SEÚL · Especificación v1.0 · Base: prototipo V13 · 4 de diciembre de 2026**

PostgreSQL. UUID para identificadores internos, timestamptz UTC, moneda ARS e importes bigint en centavos. Fechas de vigencia en UTC con interpretación comercial America/Argentina/Cordoba. PK `id` salvo tablas puente; FK explícitas. No borrar datos históricos referenciados.

| Entidad | Campos principales / restricciones |
|---|---|
| categories | id, name, slug UNIQUE, active |
| collections | id, name, slug UNIQUE, active |
| product_collections | product_id, collection_id PK compuesta |
| products | id, category_id, name, slug UNIQUE, description, price_minor ≥0, compare_price_minor nullable, status, featured, timestamps |
| variants | id, product_id, color, color_hex, size, sku UNIQUE, active; UNIQUE(product_id,color,size) con normalización |
| product_images | id, product_id, variant_id nullable, storage_path, alt, sort_order; variante debe pertenecer al producto |
| inventory | variant_id PK, on_hand ≥0, reserved ≥0, CHECK reserved ≤ on_hand |
| inventory_movements | id, variant_id, delta, type, reason, order_id nullable, actor_id nullable, created_at, idempotency_key UNIQUE |
| customers | id, normalized_email UNIQUE, name, phone, timestamps |
| orders | id, number UNIQUE, customer_id, contact_snapshot, address_snapshot, pickup_snapshot, fulfillment_method, order_status, subtotal_minor, discount_minor, shipping_minor, total_minor, currency, timestamps; total = subtotal − discount + shipping |
| order_items | id, order_id, variant_id, name/color/size/sku snapshots, quantity >0, unit_price_minor, discount_minor |
| reservations | id, order_id, status, expires_at |
| reservation_items | reservation_id, variant_id, quantity >0, PK compuesta |
| payments | id, order_id, provider, provider_payment_id UNIQUE nullable, preference_id, status, amount_minor, currency, timestamps |
| payment_events | id, provider, event_key, received_at, status, UNIQUE(provider,event_key) |
| shipments | id, order_id, provider, status, tracking_code, label_storage_path, timestamps |
| promotions | id, name, type, active, starts_at, ends_at, min_qty, value_minor or percentage_bps, coupon_normalized UNIQUE nullable, max_uses nullable, stackable, priority |
| promotion_products / promotion_categories / promotion_collections | promoción y entidad elegible, PK compuesta |
| promotion_redemptions | id, promotion_id, order_id, status, applied_discount_minor, UNIQUE(promotion_id,order_id) |
| order_events | id, order_id, actor_id nullable, kind, old_status, new_status, note, created_at |
| tracking_tokens | id, order_id, token_hash UNIQUE, expires_at, revoked_at |
| return_requests | id, order_id, type, reason, status, note, timestamps |
| return_items | return_id, order_item_id, quantity, PK compuesta |
| refunds | id, payment_id, return_id nullable, provider_refund_id UNIQUE nullable, amount_minor, status |
| notifications | id, order_id, type, destination, status, attempts, idempotency_key UNIQUE, timestamps |
| store_settings | singleton id, public contact, pickup address/hours, stock_threshold, shipping fallback configuration |
| admin_members | user_id PK FK auth.users, active, role |

```mermaid
erDiagram
  CATEGORIES ||--o{ PRODUCTS : contains
  PRODUCTS ||--o{ VARIANTS : has
  PRODUCTS ||--o{ PRODUCT_IMAGES : has
  VARIANTS ||--|| INVENTORY : tracks
  VARIANTS ||--o{ INVENTORY_MOVEMENTS : records
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--|{ ORDER_ITEMS : contains
  VARIANTS ||--o{ ORDER_ITEMS : referenced
  ORDERS ||--o{ PAYMENTS : attempts
  ORDERS ||--o{ RESERVATIONS : reserves
  RESERVATIONS ||--|{ RESERVATION_ITEMS : contains
  ORDERS ||--o{ SHIPMENTS : ships
  ORDERS ||--o{ ORDER_EVENTS : records
  ORDERS ||--o{ TRACKING_TOKENS : authorizes
  ORDERS ||--o{ PROMOTION_REDEMPTIONS : applies
  PROMOTIONS ||--o{ PROMOTION_REDEMPTIONS : grants
  ORDERS ||--o{ RETURN_REQUESTS : receives
  RETURN_REQUESTS ||--|{ RETURN_ITEMS : contains
  PAYMENTS ||--o{ REFUNDS : refunds
  ORDERS ||--o{ NOTIFICATIONS : triggers
```

Índices: variantes por producto, productos por categoría/estado, pedidos por customer_id/created_at/estado, reservas por expires_at/status, movimientos por variante/fecha, eventos por pedido/fecha. Las restricciones entre tablas y transiciones se implementan mediante RPC transaccionales. Modelo conceptual, no migración SQL ejecutable.
