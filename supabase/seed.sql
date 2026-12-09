-- Development-only metadata for repository assets. No Storage objects are created.
begin;

insert into seul.categories (id, name, slug)
values ('10000000-0000-4000-8000-000000000001', 'Remeras', 'remeras');

insert into seul.collections (id, name, slug)
values ('10000000-0000-4000-8000-000000000002', 'Essentials', 'essentials');

insert into seul.media_assets (id, bucket, object_path, width, height, mime_type)
values
  ('20000000-0000-4000-8000-000000000001', 'repo-demo', 'assets/products/essential-blanco.webp', 224, 195, 'image/webp'),
  ('20000000-0000-4000-8000-000000000002', 'repo-demo', 'assets/products/essential-gris-melange.webp', 224, 195, 'image/webp'),
  ('20000000-0000-4000-8000-000000000003', 'repo-demo', 'assets/products/essential-azul-marino.webp', 224, 195, 'image/webp'),
  ('20000000-0000-4000-8000-000000000004', 'repo-demo', 'assets/products/essential-negro.webp', 225, 195, 'image/webp'),
  ('20000000-0000-4000-8000-000000000005', 'repo-demo', 'assets/products/detalle-dtf.webp', 560, 384, 'image/webp'),
  ('20000000-0000-4000-8000-000000000006', 'repo-demo', 'assets/references/tabla-talles.webp', 667, 1000, 'image/webp');

insert into seul.size_guides (id, name, media_asset_id, alt)
values ('10000000-0000-4000-8000-000000000003', 'Guía sintética Essential',
  '20000000-0000-4000-8000-000000000006', 'Referencia visual del repositorio. Mediciones de prueba sintéticas.');

insert into seul.size_guide_measurements
  (size_guide_id, size, measurement, unit, value, size_sort_order, sort_order)
select '10000000-0000-4000-8000-000000000003', s.size, m.measurement, 'cm', m.value, s.position, m.position
from (values ('S', 1, 50, 68), ('M', 2, 53, 70), ('L', 3, 56, 72), ('XL', 4, 59, 74), ('XXL', 5, 62, 76))
  as s(size, position, width, length)
cross join lateral (values ('ancho', s.width, 1), ('largo', s.length, 2)) as m(measurement, value, position);

insert into seul.products
  (id, category_id, size_guide_id, name, slug, description, details, price_minor, status, featured, published_at)
values ('10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000003', 'Remera Essential', 'remera-essential',
  'Remera regular fit de algodón, 100% argentina. Catálogo sintético de desarrollo.',
  'Estampado DTF y etiqueta cosida en la manga.', 2500000, 'published', true, '2026-01-01 00:00:00+00');

insert into seul.product_collections (product_id, collection_id, sort_order)
values ('10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 1);

insert into seul.product_colors (id, product_id, name, slug, hex, sort_order)
select ('30000000-0000-4000-8000-' || lpad(position::text, 12, '0'))::uuid,
  '10000000-0000-4000-8000-000000000004', name, slug, hex, position
from (values (1, 'Blanco', 'blanco', '#f5f5f5'), (2, 'Gris melange', 'gris-melange', '#a9a9a9'),
  (3, 'Azul marino', 'azul-marino', '#17233b'), (4, 'Negro', 'negro', '#171717'))
  as c(position, name, slug, hex);

with inserted_variants as (
  insert into seul.variants (id, product_id, color_id, size, size_sort_order, sku)
  select ('40000000-0000-4000-8000-' || lpad(((c.sort_order - 1) * 5 + s.position)::text, 12, '0'))::uuid,
    c.product_id, c.id, s.size, s.position, 'ESS-' || code.sku_code || '-' || s.size
  from seul.product_colors c
  join (values ('blanco', 'BLA'), ('gris-melange', 'GRI'), ('azul-marino', 'AZM'), ('negro', 'NEG'))
    as code(slug, sku_code) on code.slug = c.slug
  cross join (values ('S', 1), ('M', 2), ('L', 3), ('XL', 4), ('XXL', 5)) as s(size, position)
  where c.product_id = '10000000-0000-4000-8000-000000000004'
  returning id, size, sku
)
insert into seul.inventory (variant_id, on_hand)
select id, case when size = 'XXL' then 0 when sku = 'ESS-BLA-S' then 2 else 8 end
from inserted_variants;

-- Zero balances need no receipt; the movement contract requires a strictly positive delta.
insert into seul.inventory_movements (id, variant_id, effect_id, type, on_hand_delta, reason, actor_context)
select ('50000000-0000-4000-8000-' || right(variant_id::text, 12))::uuid, variant_id,
  '10000000-0000-4000-8000-000000000005', 'receipt', on_hand, 'Apertura sintética', 'seed:local'
from seul.inventory i
join seul.variants v on v.id = i.variant_id
where i.on_hand > 0 and v.product_id = '10000000-0000-4000-8000-000000000004';

insert into seul.product_images (id, product_id, media_asset_id, color_id, alt, role)
select ('60000000-0000-4000-8000-' || lpad(sort_order::text, 12, '0'))::uuid,
  product_id, ('20000000-0000-4000-8000-' || lpad(sort_order::text, 12, '0'))::uuid,
  id, 'Remera Essential ' || name || '. Imagen de desarrollo.', 'primary'
from seul.product_colors where product_id = '10000000-0000-4000-8000-000000000004';

insert into seul.product_images (id, product_id, media_asset_id, alt, caption, role)
values ('60000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000004',
  '20000000-0000-4000-8000-000000000005', 'Detalle de estampado DTF',
  'Referencia compartida del repositorio para desarrollo.', 'reference');

insert into seul.store_settings (low_stock_threshold)
values (3);

insert into seul.promotions (id, name)
values ('70000000-0000-4000-8000-000000000001', 'Pack Essential x3');

insert into seul.promotion_versions (id, promotion_id, version, type, starts_at, pack_price_minor)
values ('70000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001',
  1, 'fixed_pack_price', '2026-01-01 00:00:00+00', 6000000);

insert into seul.promotion_pack_components (promotion_version_id, product_id, required_quantity)
values ('70000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 3);

commit;
