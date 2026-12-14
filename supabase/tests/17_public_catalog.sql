begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, pg_catalog;
select plan(34);
update seul.store_settings set catalog_demo_media_enabled=true where id=1;

select ok((select count(*)=4 and bool_and(prosecdef and provolatile='s'
  and proowner='seul_catalog_reader'::regrole and proconfig=array['search_path=pg_catalog']
  and has_function_privilege('anon',oid,'EXECUTE')
  and has_function_privilege('authenticated',oid,'EXECUTE')
  and not has_function_privilege('service_role',oid,'EXECUTE'))
  from pg_proc where pronamespace='api'::regnamespace)
  and not has_schema_privilege('seul_catalog_reader','api','CREATE')
  and not pg_has_role('anon','seul_catalog_reader','MEMBER')
  and not pg_has_role('authenticated','seul_catalog_reader','MEMBER')
  and not pg_has_role('service_role','seul_catalog_reader','MEMBER'),
  'only the bounded read contracts use the dedicated role and explicit grants');

select is(api.list_products()->>'total','4','catalog pages by product and color');
select is(api.list_products(q=>'  RÉMERA    azul ')->>'total','1','literal terms match name and color without case or common accents');
select is(api.list_products(q=>'%')->>'total','0','search treats wildcards literally');
select is(api.list_products(q=>'   ')->>'total','4','whitespace-only search is unfiltered');
select is(api.list_products(page=>2,page_size=>2,sort=>'az')#>>'{items,0,color,slug}','gris-melange','sorted second page');
select is(api.list_products(page=>3,page_size=>2)->'items','[]'::jsonb,'past end yields an empty page');
select is(api.list_products(sort=>'za')#>>'{items,0,color,slug}','negro','reverse color order');
select is(api.list_products(category=>'does-not-exist')->>'total','0','unknown category does not leak results');
select is(api.list_categories()->>'total','1','only categories with visible products');
select is(api.list_collections()->>'total','1','only collections with visible products');
select throws_ok($q$select api.list_products(page_size=>51)$q$,'22023',null,'page limit');
select throws_ok($q$select api.list_products(colors=>array[null::text])$q$,'22023',null,'null filter item');
select throws_ok($q$select api.list_products(sort=>'name;')$q$,'22023',null,'no arbitrary order expressions');
select throws_ok($q$select api.get_product('../x')$q$,'22023',null,'malformed slug');

update seul.variants set active=false where sku='ESS-BLA-S';
select is(api.list_products(colors=>array['blanco'],sizes=>array['S'])->>'total','0','size and color must match one active variant');
select is(jsonb_array_length(api.get_product('remera-essential')->'variants'),19,'inactive variant excluded from detail');
select is(api.get_product('remera-essential')->>'priceMinor','2500000','base price in cents');
select is(api.get_product('remera-essential')->'comparePriceMinor','null'::jsonb,'missing compare price');
update seul.products set compare_price_minor=3000000 where slug='remera-essential';
select is(api.get_product('remera-essential')->>'comparePriceMinor','3000000','compare price published in cents');
update seul.variants set price_override_minor=0 where sku='ESS-BLA-M';
select is(api.list_products(colors=>array['blanco'],sizes=>array['M'])#>>'{items,0,priceMinor}','0','zero override is preserved');
update seul.variants set price_override_minor=3100000 where sku='ESS-BLA-L';
select is(api.list_products(colors=>array['blanco'],sizes=>array['L'])#>>'{items,0,priceMinor}','3100000','positive override is preserved');
select is((select public_low_stock_threshold from seul.store_settings),3,'independent public default is three');
select throws_ok($q$update seul.store_settings set public_low_stock_threshold=-1$q$,'23514',null,'public threshold is nonnegative');
update seul.inventory set on_hand=3 where variant_id=(select id from seul.variants where sku='ESS-BLA-M');
select is((select v->>'availability' from jsonb_array_elements(api.get_product('remera-essential')->'variants') v
  where v->>'id'=(select id::text from seul.variants where sku='ESS-BLA-M')),'low_stock','threshold 3 is inclusive');
update seul.inventory set on_hand=4 where variant_id=(select id from seul.variants where sku='ESS-BLA-M');
select is((select v->>'availability' from jsonb_array_elements(api.get_product('remera-essential')->'variants') v
  where v->>'id'=(select id::text from seul.variants where sku='ESS-BLA-M')),'available','one unit above threshold is available');
update seul.inventory set on_hand=3 where variant_id=(select id from seul.variants where sku='ESS-BLA-M');
update seul.store_settings set public_low_stock_threshold=0;
select is((select low_stock_threshold from seul.store_settings),3,'internal threshold is untouched');
select is((select v->>'availability' from jsonb_array_elements(api.get_product('remera-essential')->'variants') v
  where v->>'id'=(select id::text from seul.variants where sku='ESS-BLA-M')),'available','public threshold zero suppresses low_stock');
select ok(exists(select 1 from jsonb_array_elements(api.get_product('remera-essential')->'variants') v
  where v->>'availability'='out_of_stock' and not (v ?| array['available','on_hand','reserved','sku'])),
  'sold-out state is public without stock counts or SKU');

insert into seul.media_assets(id,bucket,object_path,width,height)
values ('d2000000-0000-4000-8000-000000000001','repo-demo','assets/products/private.webp',99,99);
insert into seul.product_images(product_id,media_asset_id,alt)
select id,'d2000000-0000-4000-8000-000000000001','Private fixture' from seul.products where slug='remera-essential';
select ok(jsonb_array_length(api.get_product('remera-essential')->'photos')=5
  and api.get_product('remera-essential')::text not like '%private.webp%'
  and api.get_product('remera-essential')::text not like '%assets/%',
  'associating an unapproved resource does not publish it');
select is(jsonb_array_length(api.get_product('remera-essential')#>'{sizeGuide,measurements}'),10,'size guide is embedded');
update seul.size_guides set media_asset_id='d2000000-0000-4000-8000-000000000001';
select is(api.get_product('remera-essential')->'sizeGuide','null'::jsonb,'an unauthorized guide stays private as a whole');

update seul.products set status='draft' where slug='remera-essential';
select ok(api.get_product('remera-essential') is null and api.list_products()->>'total'='0'
  and api.list_categories()->>'total'='0' and api.list_collections()->>'total'='0',
  'drafts are hidden from detail, counts and taxonomy');
update seul.products set status='archived',archived_at=now() where slug='remera-essential';
select ok(api.get_product('remera-essential') is null and api.list_products()->>'total'='0'
  and not has_schema_privilege('anon','seul','USAGE')
  and not has_function_privilege('service_role','api.get_product(text)','EXECUTE'),
  'archived products stay hidden and the private boundary persists');

select * from finish();
rollback;
