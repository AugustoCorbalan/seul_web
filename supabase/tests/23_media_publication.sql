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

select plan(42);
select exists(select from pg_stat_activity where backend_type='pg_cron launcher')
  and current_setting('cron.database_name',true)=current_database() as media_cron_ready
\gset
\if :media_cron_ready
create extension if not exists pg_cron;
select is(pg_temp.finish(40,width=>100,height=>100),'verified','original fixture verified');
select is(pg_temp.finish(42,actor=>2,asset=>repeat('b',32)),'verified','second original fixture verified');

create function pg_temp.reserve(n int, actor int default 1, assurance text default 'aal2')
returns jsonb language sql as $$
  select seul.edge_prepare_media_publication(pg_temp.ident(actor),pg_temp.ident(actor+20),
    assurance,extract(epoch from now())::bigint+600,pg_temp.ident(n));
$$;
update seul.media_assets set reconcile_phase='complete',reconcile_next_at=null,
  reconcile_first_completed_at=signature_issued_at+interval '2 hours',
  reconcile_final_completed_at=signature_issued_at+interval '24 hours'
where provider_account='seul-media-fixture' and id<>pg_temp.ident(42);
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture'),0::bigint,'scheduler starts idle');
do $$
begin
  perform seul.ensure_media_signing_fixture_job();
  perform cron.alter_job((select jobid from cron.job where jobname='seul-media-signing-fixture'),active:=false);
end;
$$;
select throws_ok($q$select pg_temp.reserve(40,2)$q$,'55006',null,'disabled scheduler prevents reservation');
select ok((select lifecycle_state='verified' and commercial_public_id is null and publish_reconcile_next_at is null
  from seul.media_assets where id=pg_temp.ident(40)),'scheduler failure rolls back identity and obligation');
select is((select count(*) from seul.admin_audit_events where resource_id=pg_temp.ident(40)
  and action='reserve_media_publication'),0::bigint,'scheduler failure rolls back the reservation audit');
do $$ begin perform cron.unschedule('seul-media-signing-fixture'); end; $$;
create temp table publication_claim as select pg_temp.reserve(40,2) as claim;
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture' and active),1::bigint,'publication after closed upload reactivates the shared scheduler');
select ok((select publish_reconcile_next_at between clock_timestamp()+interval '4 minutes 55 seconds'
  and clock_timestamp()+interval '5 minutes' from seul.media_assets where id=pg_temp.ident(40)),'first publication obligation is due in five minutes');
create function pg_temp.publish(n int, actor int default 2, asset text default repeat('c',32),
  w int default 100, marker text default repeat('a',32)||'_7', seconds int default 600,
  token uuid default null)
returns text language sql as $$
  select seul.edge_finish_media_publication(pg_temp.ident(actor),pg_temp.ident(actor+20),
    'aal2',extract(epoch from now())::bigint+seconds,pg_temp.ident(n),
    coalesce(token,(claim->>'token')::uuid),'seul-media-fixture',claim->>'publicId',
    asset,8,'image','upload','jpg',2000,w,100,marker) from publication_claim;
$$;

select is((select claim->>'state' from publication_claim),'reserved','an authorized admin can reserve a verified original');
select is((select lifecycle_state from seul.media_assets where id=pg_temp.ident(40)),'publish_pending','reservation is not publication');
select throws_ok($q$select pg_temp.reserve(40)$q$,'55000',null,'lease excludes simultaneous processing');
select throws_ok($q$update seul.media_assets set lifecycle_state='publish_pending',
  commercial_public_id='seul/commercial/'||repeat('e',32),
  publish_reconcile_next_at=clock_timestamp()+interval '5 minutes',
  publish_execution_token=gen_random_uuid(),publish_lease_until=clock_timestamp()+interval '90 seconds',
  reconcile_execution_token=gen_random_uuid(),
  reconcile_lease_until=signature_issued_at+interval '2 hours 1 minute' where id=pg_temp.ident(42)$q$,
  '23514','new row for relation "media_assets" violates check constraint "media_assets_publish_lease"',
  'reconciliation cannot claim a publication lease already held');
update seul.media_assets set reconcile_execution_token=gen_random_uuid(),
  reconcile_lease_until=reconcile_next_at+interval '1 minute' where id=pg_temp.ident(42);
select throws_ok($q$select pg_temp.reserve(42)$q$,'55000',null,'publication cannot claim active reconciliation');
select throws_ok($q$select pg_temp.reserve(40,3)$q$,'42501',null,'operator cannot reserve');
select throws_ok($q$select pg_temp.reserve(40,1,'aal1')$q$,'42501',null,'AAL1 cannot reserve');
select throws_ok($q$select pg_temp.reserve(41)$q$,'55000',null,'unverified original cannot be processed');
select throws_ok($q$select pg_temp.publish(40,asset=>repeat('a',32))$q$,'P0502',null,'copy identity must be independent');
select throws_ok($q$select pg_temp.publish(40,w=>101)$q$,'P0502',null,'copy cannot enlarge an original');
select throws_ok($q$select pg_temp.publish(40,marker=>'wrong')$q$,'P0502',null,'copy must match the verified source');
select throws_ok($q$select pg_temp.publish(40,seconds=>-1)$q$,'42501',null,'expired credential cannot commit');
select throws_ok($q$select pg_temp.publish(40,token=>gen_random_uuid())$q$,'55000',null,'stale worker cannot commit');
update seul.admin_members set role='operator' where id=pg_temp.ident(12);
select throws_ok($q$select pg_temp.publish(40)$q$,'42501',null,'demotion during external processing blocks finalization');
select ok((select publish_reconcile_next_at is not null from seul.media_assets where id=pg_temp.ident(40)),
  'demotion preserves the committed obligation');
update seul.media_assets set reconcile_phase='complete',reconcile_next_at=null,
  reconcile_execution_token=null,reconcile_lease_until=null,
  reconcile_first_completed_at=signature_issued_at+interval '2 hours',
  reconcile_final_completed_at=signature_issued_at+interval '24 hours'
where id=pg_temp.ident(42);
update seul.media_assets set publish_reconcile_next_at=clock_timestamp()-interval '1 second' where id=pg_temp.ident(40);
select seul.tick_media_signing_fixture();
select is((select publish_reconcile_attempts from seul.media_assets where id=pg_temp.ident(40)),0,'tick respects a live publication lease');
update seul.admin_members set role='admin' where id=pg_temp.ident(12);
update seul.media_assets set publish_lease_until=clock_timestamp()-interval '1 second' where id=pg_temp.ident(40);
select throws_ok($q$select pg_temp.publish(40)$q$,'55000',null,'a stalled external request cannot finish after its lease');
select seul.tick_media_signing_fixture();
select ok((select publish_reconcile_attempts=1 and publish_reconcile_next_at > clock_timestamp()
  and lifecycle_state='publish_pending' from seul.media_assets where id=pg_temp.ident(40)),'tick backs off without publishing');
update seul.media_assets set publish_reconcile_next_at=clock_timestamp()-interval '1 second' where id=pg_temp.ident(40);
select seul.tick_media_signing_fixture();
select ok((select publish_reconcile_attempts=2 and publish_reconcile_next_at > clock_timestamp()+interval '9 minutes'
  from seul.media_assets where id=pg_temp.ident(40)),'a repeated tick increases the backoff');
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture' and active),1::bigint,'publication-only backlog prevents unscheduling');
create temp table replacement_claim as select pg_temp.reserve(40,2) as claim;
select is((select claim->>'publicId' from replacement_claim),
  (select claim->>'publicId' from publication_claim),'reclaim retains the identity after an uncertain result');
select isnt((select claim->>'token' from replacement_claim),
  (select claim->>'token' from publication_claim),'reclaim replaces the execution token');
update publication_claim set claim=(select claim from replacement_claim);
select is(pg_temp.publish(40),'published','verified copy is published');
select is(pg_temp.reserve(40)->>'state','published','retry after a lost response is stable');
select is((select original_asset_id from seul.media_assets where id=pg_temp.ident(40)),repeat('a',32),'original identity is preserved');
select is((select reconcile_phase from seul.media_assets where id=pg_temp.ident(40)),'complete','publication preserves the independent upload phase');
select is((select publish_reconcile_next_at from seul.media_assets where id=pg_temp.ident(40)),null::timestamptz,'verified completion clears only the publication obligation');
select seul.tick_media_signing_fixture();
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture'),0::bigint,'job is removed once both queues are empty');
select lives_ok($q$select seul.tick_media_signing_fixture()$q$,'repeated drain is idempotent');
select throws_ok($q$update seul.media_assets set lifecycle_state='publish_pending',
  commercial_public_id='seul/commercial/'||repeat('e',32) where id=pg_temp.ident(42)$q$,
  '23514',null,'pending publication cannot exist without an obligation');
select ok(not has_function_privilege('seul_admin_edge','seul.tick_media_signing_fixture()','execute'),'scheduler tick remains private');
select is((select count(*) from seul.admin_audit_events where resource_id=pg_temp.ident(40)
  and action in ('reserve_media_publication','publish_media')),2::bigint,'audited reservation and publication once each');
update seul.media_assets set lifecycle_state='delete_pending',delete_requested_at=clock_timestamp() where id=pg_temp.ident(42);
select throws_ok($q$select pg_temp.reserve(42)$q$,'55000',null,'deletion wins before reservation');
select ok(not has_function_privilege('seul_admin_edge','seul.lock_media_publication(uuid,uuid,text,bigint,uuid)','EXECUTE'),'internal lock helper is private');
\else
select * from skip(42,'publication scheduler tests require a preloaded pg_cron launcher');
\endif

select * from finish();
rollback;
