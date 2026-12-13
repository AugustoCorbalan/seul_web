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

create function pg_temp.asset_name(n int) returns text language sql immutable as $$
  select 'seul/original/' || lpad(n::text,32,'0');
$$;
insert into seul.media_assets(id,provider,provider_account,lifecycle_state,original_public_id,
  issued_by,issuance_key,signing_protocol,signing_key_ref,signing_algorithm,signing_preset,
  signature_issued_at,signature_expires_at,intent_expires_at,reconcile_phase,reconcile_next_at,reconcile_attempts)
select pg_temp.ident(n),'cloudinary','seul-media-fixture','awaiting_upload',pg_temp.asset_name(n),
  pg_temp.ident(10+a),pg_temp.ident(n+100),1,'fixture-v1','sha256','fixture-preset-v1',
  t,t+interval '1 hour',t+make_interval(mins=>m),'first',t+interval '2 hours',0
from (values (40,1,15),(41,1,15),(42,2,15),(43,1,1),(44,1,15),(45,1,15),(46,3,15)) f(n,a,m)
cross join lateral (select date_trunc('second',now())-interval '2 minutes' t) stamp;

create function pg_temp.prepare(n int, actor int default 1, assurance text default 'aal2', seconds int default 600)
returns jsonb language sql as $$
  select seul.edge_prepare_media_confirmation(pg_temp.ident(actor),pg_temp.ident(actor+20),
    assurance,floor(extract(epoch from clock_timestamp()))::bigint+seconds,pg_temp.ident(n));
$$;
create function pg_temp.finish(n int, actor int default 1, asset text default repeat('a',32),
  format text default 'jpg', bytes bigint default 10000000, width bigint default 5000, height bigint default 5000,
  delivery text default 'authenticated', cloud text default 'seul-media-fixture', version bigint default 7,
  resource_type text default 'image', public_id text default null)
returns text language sql as $$
  select seul.edge_finish_media_confirmation(pg_temp.ident(actor),pg_temp.ident(actor+20),
    'aal2',floor(extract(epoch from clock_timestamp()))::bigint+600,pg_temp.ident(n),
    cloud,coalesce(public_id,pg_temp.asset_name(n)),asset,version,resource_type,delivery,format,bytes,width,height);
$$;

select plan(24);
select exists(select from pg_stat_activity where backend_type='pg_cron launcher')
  and current_setting('cron.database_name',true)=current_database() as media_cron_ready
\gset
\if :media_cron_ready
create extension if not exists pg_cron;
select is(pg_temp.finish(40,width=>100,height=>100),'verified','deletion fixture verified');
create function pg_temp.remove_media(n int, a int default 1, recent boolean default true, auto boolean default false)
returns text language sql as $$
  select seul.request_media_deletion(pg_temp.ident(a), pg_temp.ident(a+20), 'aal2',
    floor(extract(epoch from clock_timestamp()))::bigint - case when recent then 0 else 601 end,
    floor(extract(epoch from clock_timestamp()))::bigint+600,pg_temp.ident(n),auto);
$$;
select throws_ok($q$select pg_temp.remove_media(40,2)$q$,'42501',null,'manual admin denied');
select throws_ok($q$select pg_temp.remove_media(40,1,false)$q$,'42501',null,'manual owner needs recent MFA');
select throws_ok($q$select pg_temp.remove_media(40,3,true,true)$q$,'42501',null,'automatic operator denied');
insert into seul.size_guides(name,media_asset_id,alt) values ('Delete fixture',pg_temp.ident(40),'test');
select throws_ok($q$select pg_temp.remove_media(40)$q$,'55000',null,'referenced asset cannot be deleted manually');
select is(pg_temp.remove_media(40,2,true,true),'referenced','automatic cleanup leaves referenced assets alone');
delete from seul.size_guides where media_asset_id=pg_temp.ident(40);
select is(pg_temp.remove_media(40,2,true,true),'delete_pending','trusted authorized admin edit queues deletion');
select throws_ok($q$insert into seul.size_guides(name,media_asset_id,alt) values ('Racing reference',pg_temp.ident(40),'test')$q$,
  '23503',null,'pending deletion blocks attachment');
create temp table deletion_claim as select seul.claim_media_deletion(pg_temp.ident(40)) as data;
select throws_ok($q$select seul.claim_media_deletion(pg_temp.ident(40))$q$,'55000',null,'active lease excludes another claim');
select is((select seul.edge_finish_media_deletion(pg_temp.ident(40),(data->>'token')::uuid,false,true) from deletion_claim),
  'delete_pending','uncertain original keeps deletion pending');
select is(pg_temp.remove_media(40),'delete_pending','manual replay is idempotent');
select is(pg_temp.finish(41,actor=>1,asset=>repeat('b',32)),'verified','late-copy fixture is verified');
delete from auth.sessions where id=pg_temp.ident(21);
update seul.media_assets set delete_next_at=clock_timestamp() where id=pg_temp.ident(40);
update deletion_claim set data=seul.claim_media_deletion(pg_temp.ident(40));
select is((select seul.edge_finish_media_deletion(pg_temp.ident(40),(data->>'token')::uuid,true,true) from deletion_claim),
  'deleted','technical recovery can finish after the actor is revoked');
select ok((select original_public_id=pg_temp.asset_name(40) and reconcile_phase='first'
  and original_absent_at is not null and delete_next_at is null from seul.media_assets where id=pg_temp.ident(40)),
  'deletion retains identity and upload reconciliation');
select is((select count(*) from seul.admin_audit_events where resource_id=pg_temp.ident(40)
  and action in ('queue_unreferenced_media_deletion','complete_media_deletion')),2::bigint,'one queue and one completion audit');
select ok(not has_function_privilege('seul_admin_edge','seul.request_media_deletion(uuid,uuid,text,bigint,bigint,uuid,boolean)','EXECUTE'),
  'Edge cannot select automatic mode');
update seul.media_assets set reconcile_phase='complete',reconcile_next_at=null,
  reconcile_first_completed_at=signature_issued_at+interval '2 hours',
  reconcile_final_completed_at=signature_issued_at+interval '24 hours'
where provider_account='seul-media-fixture';
select seul.tick_media_signing_fixture();
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture'),0::bigint,'empty scheduler stops');
select is(pg_temp.remove_media(42,2,true,true),'delete_pending','deletion alone restarts the scheduler');
select seul.tick_media_signing_fixture();
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture' and active),1::bigint,
  'deletion-only backlog keeps the shared job active');
update deletion_claim set data=seul.claim_media_deletion(pg_temp.ident(42));
select is((select seul.edge_finish_media_deletion(pg_temp.ident(42),(data->>'token')::uuid,true,true) from deletion_claim),
  'deleted','technical recovery can resolve the final deletion');
select seul.tick_media_signing_fixture();
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture'),0::bigint,'scheduler stops after final deletion');
update seul.media_assets set lifecycle_state='publish_pending',
  commercial_public_id='seul/commercial/'||repeat('b',32),
  publish_reconcile_next_at=clock_timestamp(),
  publish_execution_token=gen_random_uuid(),publish_lease_until=clock_timestamp()-interval '1 second'
where id=pg_temp.ident(41);
select is(pg_temp.remove_media(41,2,true,true),'delete_pending','an expired publication lease permits deletion reservation');
update deletion_claim set data=seul.claim_media_deletion(pg_temp.ident(41));
select is((select seul.edge_finish_media_deletion(pg_temp.ident(41),(data->>'token')::uuid,true,true) from deletion_claim),
  'deleted','both identities can be absent before a commercial copy materializes');
select seul.tick_media_signing_fixture();
select ok((select publish_reconcile_next_at is not null and delete_next_at is null
  from seul.media_assets where id=pg_temp.ident(41))
  and exists(select from cron.job where jobname='seul-media-signing-fixture' and active),
  'uncertain publication keeps its own obligation and the Cron after deletion');
\else
select * from skip(24,'deletion scheduler tests require pg_cron');
\endif
select * from finish();
rollback;
