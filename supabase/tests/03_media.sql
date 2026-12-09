begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(15);

select lives_ok($sql$insert into seul.products(id, name, slug, description, price_minor) values ('aaaaaaaa-0000-4000-8000-000000000001', 'Rollback fixture', 'test-other', '', 100);
insert into seul.product_colors(id, product_id, name, slug) values ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Blanco', 'blanco');
insert into seul.variants(id,product_id,color_id,size,size_sort_order,sku) values('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002','S',1,'TEST-OTH');$sql$, 'rollback-only product fixtures');

select throws_ok($sql$insert into seul.media_assets(bucket, object_path,width,height) select bucket,object_path,width,height from seul.media_assets where id='20000000-0000-4000-8000-000000000001'$sql$, '23505', null, 'asset unique by bucket and path');

select throws_ok($sql$insert into seul.media_assets(bucket,object_path,width,height) values('test','zero',0,1)$sql$, '23514', null, 'width must be positive');

select throws_ok($sql$insert into seul.media_assets(bucket,object_path,width,height) values('test','zero',1,0)$sql$, '23514', null, 'height must be positive');

select throws_ok($sql$insert into seul.size_guide_measurements(size_guide_id,size,measurement,unit,value,size_sort_order) values('10000000-0000-4000-8000-000000000003','42','width','cm',0,0)$sql$, '23514', null, 'measurement must be positive');

select lives_ok($sql$insert into seul.size_guide_measurements(size_guide_id,size,measurement,unit,value,size_sort_order) values('10000000-0000-4000-8000-000000000003','42','width','cm',25.5,6)$sql$, 'precise positive size measurement');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role,color_id,variant_id) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','Test','primary','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001')$sql$, '23514', null, 'mutually exclusive image scopes');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role,color_id) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','Test','primary','aaaaaaaa-0000-4000-8000-000000000002')$sql$, '23503', null, 'foreign color scope');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role,variant_id) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','Test','primary','aaaaaaaa-0000-4000-8000-000000000003')$sql$, '23503', null, 'foreign variant scope');

select lives_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','Test','primary')$sql$, 'reuse color asset in general scope');

select lives_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role,variant_id) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','Test','primary','40000000-0000-4000-8000-000000000001')$sql$, 'reuse same asset for variant scope');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','Test','primary')$sql$, '23505', null, 'only one general primary');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role,color_id) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','Test','primary','30000000-0000-4000-8000-000000000001')$sql$, '23505', null, 'only one color primary');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role,variant_id) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','Test','primary','40000000-0000-4000-8000-000000000001')$sql$, '23505', null, 'only one variant primary');

select throws_ok($sql$insert into seul.product_images(product_id,media_asset_id,alt,role) values('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','Test','gallery')$sql$, '23505', null, 'duplicate asset within general scope');

select * from finish();
rollback;
