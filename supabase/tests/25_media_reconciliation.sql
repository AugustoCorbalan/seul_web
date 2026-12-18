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
cross join lateral (select date_trunc('second',now())-interval '25 hours' t) stamp;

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

select plan(10);
select ok(not has_table_privilege('seul_media_worker','seul.media_assets','SELECT,UPDATE'),
 'worker cannot access media rows directly');
select ok(not has_function_privilege('seul_admin_edge','seul.media_worker_claim()','EXECUTE'),
 'admin role cannot claim worker tasks');
create temp table worker_batch as select seul.media_worker_claim() as jobs;
select ok((select jsonb_array_length(jobs)>0 from worker_batch),'due upload batch gets a lease');
select is(seul.media_worker_claim(),'[]'::jsonb,'another worker cannot claim during the live batch');
select ok(jsonb_array_length(seul.media_worker_expected((select (jobs->0->>'token')::uuid from worker_batch),null))>0,
 'the active token can read a page of expected identities');
select is(seul.media_worker_finish(pg_temp.ident(40),gen_random_uuid(),'verified'),false,
 'an unrelated token cannot acknowledge');
select is(seul.media_worker_finish(pg_temp.ident(40),(select (jobs->0->>'token')::uuid from worker_batch),'verified'),true,
 'worker acknowledgement persists the first scan');
select is((select reconcile_phase from seul.media_assets where id=pg_temp.ident(40)),'final',
 'first scan schedules the second phase');
update seul.media_assets set worker_token=gen_random_uuid(),worker_until=clock_timestamp()-interval '1 second'
where worker_token is not null;
update worker_batch set jobs=seul.media_worker_claim();
select ok((select jsonb_array_length(jobs)>0 from worker_batch),'abandoned leases can be reclaimed');
select is(seul.media_worker_finish(pg_temp.ident(40),(select (jobs->0->>'token')::uuid from worker_batch),'verified'),true,
 'the overdue final scan accepts a new acknowledgement');
select * from finish();
rollback;
