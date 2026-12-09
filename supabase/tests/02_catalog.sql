begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(24);

select lives_ok($sql$insert into seul.products(id, name, slug, description, price_minor) values ('aaaaaaaa-0000-4000-8000-000000000001', 'Rollback fixture', 'test-other', '', 100);
insert into seul.product_colors(id, product_id, name, slug) values ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Blanco', 'blanco');$sql$, 'same color slug can be used by another product');

select lives_ok($sql$insert into seul.variants(product_id,color_id,size,size_sort_order,sku) values('10000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','42',9,'TEST-42')$sql$, 'size outside S-XXL with explicit order');

select is((select size_sort_order from seul.variants where sku='TEST-42'), 9, 'explicit size ordering');

select throws_ok($sql$insert into seul.variants(product_id,color_id,size,size_sort_order,sku) values('10000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','43',9,'ESS-BLA-S')$sql$, '23505', null, 'duplicate SKU');

select throws_ok($sql$insert into seul.variants(product_id,color_id,size,size_sort_order,sku) values('10000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','S',9,'TEST-S')$sql$, '23505', null, 'duplicate product/color/size');

select throws_ok($sql$insert into seul.variants(product_id,color_id,size,size_sort_order,sku) values('10000000-0000-4000-8000-000000000004','aaaaaaaa-0000-4000-8000-000000000002','43',9,'TEST-X')$sql$, '23503', null, 'variant color must belong to product');

select throws_ok($sql$insert into seul.variants(product_id,color_id,size,size_sort_order,sku) values('10000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','43',9,' lower ')$sql$, '23514', null, 'non-normalized SKU');

select throws_ok($sql$insert into seul.variants(product_id,color_id,size,size_sort_order,sku) values('10000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','small',9,'TEST-X')$sql$, '23514', null, 'non-normalized size');

select throws_ok($sql$update seul.variants set size_sort_order=-1 where id='40000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'negative size order');

select throws_ok($sql$update seul.products set slug='Bad slug' where id='10000000-0000-4000-8000-000000000004'$sql$, '23514', null, 'non-normalized slug');

select throws_ok($sql$update seul.products set slug='remera-essential' where id='aaaaaaaa-0000-4000-8000-000000000001'$sql$, '23505', null, 'duplicate product slug');

select throws_ok($sql$insert into seul.categories(name,slug) values ('Duplicate','remeras')$sql$, '23505', null, 'duplicate category slug');

select throws_ok($sql$insert into seul.collections(name,slug) values ('Duplicate','essentials')$sql$, '23505', null, 'duplicate collection slug');

select throws_ok($sql$insert into seul.product_colors(product_id,name,slug) values ('10000000-0000-4000-8000-000000000004','Duplicate','blanco')$sql$, '23505', null, 'duplicate scoped color slug');

select throws_ok($sql$update seul.products set price_minor=-1 where id='10000000-0000-4000-8000-000000000004'$sql$, '23514', null, 'negative base price');

select throws_ok($sql$update seul.products set compare_price_minor=-1 where id='10000000-0000-4000-8000-000000000004'$sql$, '23514', null, 'negative compare price');

select throws_ok($sql$update seul.variants set price_override_minor=-1 where id='40000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'negative override');

select is((select price_minor from seul.variant_effective_prices where variant_id='40000000-0000-4000-8000-000000000001'), 2500000::bigint, 'base price without override');

update seul.variants set price_override_minor=99 where id='40000000-0000-4000-8000-000000000001';

select is((select price_minor from seul.variant_effective_prices where variant_id='40000000-0000-4000-8000-000000000001'), 99::bigint, 'positive override');

update seul.variants set price_override_minor=0 where id='40000000-0000-4000-8000-000000000001';

select is((select price_minor from seul.variant_effective_prices where variant_id='40000000-0000-4000-8000-000000000001'), 0::bigint, 'zero override is not replaced');

select throws_ok($sql$delete from seul.products where id='10000000-0000-4000-8000-000000000004'$sql$, '23503', null, 'referenced product cannot be deleted');

select throws_ok($sql$delete from seul.variants where id='40000000-0000-4000-8000-000000000001'$sql$, '23503', null, 'variant with inventory cannot be deleted');

select throws_ok($sql$update seul.products set status='published' where id='aaaaaaaa-0000-4000-8000-000000000001'$sql$, '23514', null, 'publication requires category and timestamp');

update seul.products set updated_at='2000-01-01' where id='10000000-0000-4000-8000-000000000004';

select ok((select updated_at > '2000-01-01' from seul.products where id='10000000-0000-4000-8000-000000000004'), 'update trigger overrides supplied timestamp');

select * from finish();
rollback;
