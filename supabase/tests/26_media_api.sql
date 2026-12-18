begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;

create function pg_temp.ident(n int) returns uuid language sql immutable as $$
  select ('dd000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;
insert into auth.users(id) select pg_temp.ident(n) from generate_series(1,3) n;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
  select pg_temp.ident(n+30),pg_temp.ident(n),'totp','verified',now(),now() from generate_series(1,3) n;
insert into auth.sessions(id,user_id,factor_id,aal,created_at)
  select pg_temp.ident(n+20),pg_temp.ident(n),pg_temp.ident(n+30),'aal2',now() from generate_series(1,3) n;
insert into seul.admin_members(id,auth_user_id,role,status,activated_at)
  select pg_temp.ident(n+10),pg_temp.ident(n),r,'active',now()
  from (values(1,'owner'),(2,'admin'),(3,'operator')) v(n,r);

create function pg_temp.api_media(n int, account text default 'seul-test', final text default 'published') returns uuid language plpgsql as $$
declare
  media uuid := pg_temp.ident(n);
  hist constant timestamptz := '2026-01-01 00:00:00+00';
  suffix text := lpad(n::text,32,'0');
begin
  insert into seul.media_assets(id,provider,provider_account,lifecycle_state,original_public_id,
    issued_by,issuance_key,signing_protocol,signing_key_ref,signing_algorithm,signing_preset,
    signature_issued_at,signature_expires_at,intent_expires_at,reconcile_phase,reconcile_next_at,reconcile_attempts)
  values (media,'cloudinary',account,'awaiting_upload','seul/original/'||suffix,pg_temp.ident(11),
    gen_random_uuid(),1,'key-v1','sha256','preset-v1',hist,hist+interval '1 hour',
    hist+interval '15 minutes','first',hist+interval '2 hours',0);
  if final='rejected' then
    update seul.media_assets set lifecycle_state=final where id=media;
    return media;
  end if;
  update seul.media_assets set lifecycle_state='verified',original_asset_id='e'||right(suffix,31),
    original_format='png',original_version=1,original_bytes=1000,original_verified_at=hist,
    width=1200,height=800,mime_type='image/png' where id=media;
  if final='published' then
    update seul.media_assets set lifecycle_state='published',commercial_public_id='seul/commercial/'||suffix,
      commercial_asset_id='f'||right(suffix,31),commercial_version=42,commercial_format='webp',
      commercial_width=case when n=45 then 1200 else 320 end,
      commercial_height=case when n=45 then 800 else 200 end,commercial_bytes=1000,
      commercial_verified_at=hist,published_at=hist where id=media;
  end if;
  return media;
end;
$$;

select plan(21);
select is(api.get_product('remera-essential')->'photos','[]'::jsonb,'demo is off by default');
select is(api.get_product('remera-essential')->'sizeGuide','null'::jsonb,'demo guide is off by default');
update seul.store_settings set catalog_demo_media_enabled=true where id=1;
select is(jsonb_array_length(api.get_product('remera-essential')->'photos'),5,'opt-in demo preserves existing references');
update seul.store_settings set catalog_demo_media_enabled=false where id=1;

select pg_temp.api_media(40),pg_temp.api_media(41,final=>'verified'),
  pg_temp.api_media(42,'seul-media-fixture'),pg_temp.api_media(43,final=>'rejected'),
  pg_temp.api_media(44),pg_temp.api_media(45);
update seul.media_assets set lifecycle_state='publish_pending',
  commercial_public_id='seul/commercial/'||lpad('41',32,'0'),publish_reconcile_next_at=now()
where id=pg_temp.ident(41);
insert into seul.product_images(product_id,media_asset_id,alt,variant_id,role)
select v.product_id,pg_temp.ident(40),'Published variant',v.id,'gallery'
from seul.variants v where v.sku='ESS-BLA-M';
insert into seul.product_images(product_id,media_asset_id,alt,color_id,role)
select v.product_id, pg_temp.ident(n), 'Projected image',v.color_id,'gallery'
from seul.variants v cross join (values(40),(41),(42),(44)) fixture(n) where v.sku='ESS-BLA-M';
delete from seul.product_images where media_asset_id=pg_temp.ident(44);
update seul.media_assets set lifecycle_state='delete_pending',delete_requested_at=now(),
  original_absent_at=now(),commercial_absent_at=now() where id=pg_temp.ident(44);
update seul.media_assets set lifecycle_state='deleted',deleted_at=now() where id=pg_temp.ident(44);
update seul.size_guides set media_asset_id=pg_temp.ident(40);

create temp table projected as select api.get_product('remera-essential') as data;
select is((select jsonb_array_length(data->'photos') from projected),2,'published photo and variant only');
select ok((select data::text not like '%seul/original/%' and data::text not like '%signing%' from projected),'no original or operational data');
select ok((select exists(select from jsonb_array_elements(data->'photos') p where p->>'variantId' is not null and p->>'colorSlug'='blanco') from projected),'variant and color are preserved');
select is((select data#>>'{sizeGuide,image,width}' from projected),'320','published size guide image uses verified dimensions');
select is((select data#>>'{sizeGuide,image,renditions,0,url}' from projected),
 'https://res.cloudinary.com/seul-test/image/upload/t_seul_w400/q_auto/f_auto/v42/seul/commercial/00000000000000000000000000000040.webp','exact versioned commercial URL');
select is((select jsonb_array_length(data#>'{sizeGuide,image,renditions}') from projected),1,'no duplicate srcset width for small media');
select ok((select jsonb_array_length(x#>'{items,0,image,renditions}')=1 from (select api.list_products(colors=>array['blanco']) x) l),'listing uses the same published image contract');
select is(seul.catalog_media_delivery(pg_temp.ident(43),false),null::jsonb,'rejected media cannot be projected');
select is(seul.catalog_media_delivery(pg_temp.ident(44),false),null::jsonb,'deleted media cannot be projected');
select is(seul.catalog_media_delivery(pg_temp.ident(41),false),null::jsonb,'a reserved commercial identity cannot be projected');
select ok((select array_agg(r->>'width' order by position::int)=array['400','800','1200']
  and bool_and(r->>'url' like '%/t_seul_w'||(array[400,800,1600])[position::int]||'/q_auto/f_auto/v42/%')
  from jsonb_array_elements(seul.catalog_media_delivery(pg_temp.ident(45),false)->'renditions') with ordinality as x(r,position)),
  'srcset exposes only strict recipes and reports actual non-upscaled widths');

create function pg_temp.status_as(n int, assurance text default 'aal2') returns jsonb language sql as $$
  select seul.edge_media_status(pg_temp.ident(n),pg_temp.ident(n+20),assurance,
    extract(epoch from now())::bigint+600,pg_temp.ident(40));
$$;
select ok(pg_temp.status_as(1) ? 'source' and pg_temp.status_as(2) ? 'source','owner and admin receive bounded source metadata');
select ok(not (pg_temp.status_as(3) ?| array['source','intentExpiresAt']) and pg_temp.status_as(3)->>'state'='published','operator has read-only state and commercial DTO');
select throws_ok($q$select pg_temp.status_as(1,'aal1')$q$,'42501',null,'media reads require MFA');
select ok(not has_function_privilege('anon','seul.edge_list_media(uuid,uuid,text,bigint,integer,integer)','execute')
  and not has_column_privilege('seul_catalog_reader','seul.media_assets','commercial_public_id','select'),
  'clients cannot read media directly and catalog role does not receive identity columns');
select is(jsonb_array_length(seul.edge_list_media(pg_temp.ident(3),pg_temp.ident(23),'aal2',
  extract(epoch from now())::bigint+600,1,2)->'items'),2,'administrative listing is paginated');
update seul.products set status='draft' where slug='remera-essential';
select is(api.get_product('remera-essential'),null::jsonb,'draft cannot expose published media');
update seul.admin_members set role='operator' where id=pg_temp.ident(12);
select ok(not (pg_temp.status_as(2) ? 'source'),'effective role is checked on each read');

select * from finish();
rollback;
