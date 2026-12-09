begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(26);

select is((select count(*)::integer from seul.categories), 1, 'seed count: categories');

select is((select count(*)::integer from seul.collections), 1, 'seed count: collections');

select is((select count(*)::integer from seul.media_assets), 6, 'seed count: media_assets');

select is((select count(*)::integer from seul.size_guides), 1, 'seed count: size_guides');

select is((select count(*)::integer from seul.size_guide_measurements), 10, 'seed count: size_guide_measurements');

select is((select count(*)::integer from seul.products), 1, 'seed count: products');

select is((select count(*)::integer from seul.product_collections), 1, 'seed count: product_collections');

select is((select count(*)::integer from seul.product_colors), 4, 'seed count: product_colors');

select is((select count(*)::integer from seul.variants), 20, 'seed count: variants');

select is((select count(*)::integer from seul.product_images), 5, 'seed count: product_images');

select is((select count(*)::integer from seul.inventory), 20, 'seed count: inventory');

select is((select count(*)::integer from seul.inventory_movements), 16, 'seed count: inventory_movements');

select is((select count(*)::integer from seul.store_settings), 1, 'seed count: store_settings');

select is((select count(*)::integer from seul.promotions), 1, 'seed count: promotions');

select is((select count(*)::integer from seul.promotion_versions), 1, 'seed count: promotion_versions');

select is((select count(*)::integer from seul.promotion_pack_components), 1, 'seed count: promotion_pack_components');

select is((select price_minor from seul.products where id='10000000-0000-4000-8000-000000000004' and slug='remera-essential' and name='Remera Essential'), 2500000::bigint, 'Essential base price in cents');

select results_eq(
  $$select convert_to(slug, 'UTF8') from seul.product_colors order by sort_order$$,
  $$select convert_to(slug, 'UTF8') from unnest(array['blanco','gris-melange','azul-marino','negro']) as expected(slug)$$,
  'four expected colors'
);

select results_eq(
  $$select distinct size_sort_order, convert_to(size, 'UTF8') from seul.variants order by size_sort_order$$,
  $$select pos, convert_to(size, 'UTF8') from (values (1,'S'),(2,'M'),(3,'L'),(4,'XL'),(5,'XXL')) as expected(pos,size)
    order by pos$$,
  'five ordered sizes'
);

select is((select count(distinct sku)::integer from seul.variants), 20, 'all seed SKUs unique');

select ok(not exists(select 1 from seul.variants v left join seul.inventory i on i.variant_id=v.id where i.variant_id is null), 'balance for each variant');

select ok(not exists(select 1 from seul.inventory i left join seul.inventory_movements m on m.variant_id=i.variant_id
    group by i.variant_id, i.on_hand, i.reserved
    having coalesce(sum(m.on_hand_delta),0) <> i.on_hand or coalesce(sum(m.reserved_delta),0) <> 0 or i.reserved <> 0
      or count(m.id) <> case when i.on_hand > 0 then 1 else 0 end
      or count(*) filter(where m.type <> 'receipt' or m.actor_context <> 'seed:local') > 0), 'opening receipts reconcile with balances and zero reservations');

select results_eq(
  $$select on_hand, count(*) from seul.inventory group by on_hand order by on_hand$$,
  $$values (0,4::bigint),(2,1::bigint),(8,15::bigint)$$, 'out of stock, low and sufficient stock'
);

select is((select reservation_ttl_minutes from seul.store_settings where id=1), 30, 'seed reservation TTL');

select ok(exists(select 1 from seul.promotion_versions v join seul.promotions h on h.id=v.promotion_id
    join seul.promotion_pack_components c on c.promotion_version_id=v.id
    where v.type='fixed_pack_price' and v.pack_price_minor=6000000 and not v.stackable
      and not h.active and h.name='Pack Essential x3' and c.product_id='10000000-0000-4000-8000-000000000004' and c.required_quantity=3), 'closed mock pack has correct price and composition');

select ok(not exists(select 1 from pg_constraint where connamespace='seul'::regnamespace and contype='f' and not convalidated)
  and not exists(select 1 from seul.variants v left join seul.product_colors c
    on (c.product_id,c.id)=(v.product_id,v.color_id) where c.id is null), 'seed uses validated foreign keys and consistent color ownership');

select * from finish();
rollback;
