begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(23);

select is((select required_quantity from seul.promotion_pack_components where promotion_version_id='70000000-0000-4000-8000-000000000002' and product_id='10000000-0000-4000-8000-000000000004'), 3, 'Essential pack requires three units');

select is((select stackable from seul.promotion_versions where id='70000000-0000-4000-8000-000000000002'), false, 'default stacking disabled');

select lives_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,percentage_bps) values('70000000-0000-4000-8000-000000000001',2,'percentage',now(),10000)$sql$, 'valid percentage upper boundary');

select lives_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,fixed_discount_minor) values('70000000-0000-4000-8000-000000000001',3,'fixed_discount',now(),0)$sql$, 'valid fixed discount zero boundary');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,percentage_bps) values('70000000-0000-4000-8000-000000000001',1,'percentage',now(),10)$sql$, '23505', null, 'duplicate version number');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,percentage_bps) values('70000000-0000-4000-8000-000000000001',4,'other',now(),10)$sql$, '23514', null, 'unknown promotion type');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,percentage_bps) values('70000000-0000-4000-8000-000000000001',4,'percentage',now(),null)$sql$, '23514', null, 'percentage required');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,percentage_bps) values('70000000-0000-4000-8000-000000000001',4,'percentage',now(),0)$sql$, '23514', null, 'percentage lower bound');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,percentage_bps) values('70000000-0000-4000-8000-000000000001',4,'percentage',now(),10001)$sql$, '23514', null, 'percentage upper bound');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,fixed_discount_minor) values('70000000-0000-4000-8000-000000000001',4,'fixed_discount',now(),-1)$sql$, '23514', null, 'negative discount');

select throws_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,pack_price_minor) values('70000000-0000-4000-8000-000000000001',4,'fixed_pack_price',now(),-1)$sql$, '23514', null, 'negative pack price');

select throws_ok($sql$update seul.promotion_versions set fixed_discount_minor=1 where id='70000000-0000-4000-8000-000000000002'$sql$, '23514', null, 'mutually exclusive amount parameters');

select throws_ok($sql$update seul.promotion_versions set minimum_quantity=3 where id='70000000-0000-4000-8000-000000000002'$sql$, '23514', null, 'composition is source of pack quantity');

select throws_ok($sql$update seul.promotion_versions set ends_at=starts_at where id='70000000-0000-4000-8000-000000000002'$sql$, '23514', null, 'invalid temporal validity');

select throws_ok($sql$insert into seul.promotion_pack_components(promotion_version_id,product_id,required_quantity) values('70000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004',1)$sql$, '23505', null, 'unique product within pack');

select throws_ok($sql$insert into seul.promotion_pack_components(promotion_version_id,product_id,required_quantity) values('70000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004',0)$sql$, '23514', null, 'pack component quantity must be positive');

select throws_ok($sql$insert into seul.promotion_pack_components(promotion_version_id,product_id,required_quantity) values((select id from seul.promotion_versions where promotion_id='70000000-0000-4000-8000-000000000001' and version=2),'10000000-0000-4000-8000-000000000004',1)$sql$, '23503', null, 'version 2 is not a pack');

select throws_ok($sql$insert into seul.promotion_pack_components(promotion_version_id,product_id,required_quantity) values((select id from seul.promotion_versions where promotion_id='70000000-0000-4000-8000-000000000001' and version=3),'10000000-0000-4000-8000-000000000004',1)$sql$, '23503', null, 'version 3 is not a pack');

select lives_ok($sql$insert into seul.products(id, name, slug, description, price_minor) values ('aaaaaaaa-0000-4000-8000-000000000001', 'Rollback fixture', 'test-other', '', 100);
insert into seul.product_colors(id, product_id, name, slug) values ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Blanco', 'blanco');$sql$, 'mixed pack uses rollback-only product');

select lives_ok($sql$insert into seul.promotion_versions(promotion_id,version,type,starts_at,pack_price_minor) values('70000000-0000-4000-8000-000000000001',4,'fixed_pack_price',now(),8000000)$sql$, 'mixed pack version');

select lives_ok($sql$insert into seul.promotion_pack_components(promotion_version_id,product_id,required_quantity) values((select id from seul.promotion_versions where promotion_id='70000000-0000-4000-8000-000000000001' and version=4),'aaaaaaaa-0000-4000-8000-000000000001',1)$sql$, 'mixed pack requires one other product');

select lives_ok($sql$insert into seul.promotion_pack_components(promotion_version_id,product_id,required_quantity) values((select id from seul.promotion_versions where promotion_id='70000000-0000-4000-8000-000000000001' and version=4),'10000000-0000-4000-8000-000000000004',2)$sql$, 'mixed pack requires two Essential units');

select results_eq(
  $$select pc.product_id, pc.required_quantity from seul.promotion_pack_components pc
    join seul.promotion_versions v on v.id = pc.promotion_version_id
    where v.promotion_id = '70000000-0000-4000-8000-000000000001' and v.version = 4 order by pc.product_id$$,
  $$values ('10000000-0000-4000-8000-000000000004'::uuid, 2), ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 1)$$,
  'mixed composition stores quantities by product'
);

select * from finish();
rollback;
