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

select plan(35);

select is(pg_temp.prepare(40)->>'publicId',pg_temp.asset_name(40),'prepare uses the persisted identity');
select throws_ok($q$select pg_temp.prepare(40,2)$q$, 'P0002',null,'another admin cannot read the intent');
select throws_ok($q$select pg_temp.finish(40,2)$q$, 'P0002',null,'another admin cannot confirm it');
select throws_ok($q$select pg_temp.prepare(46,3)$q$, '42501',null,'operator denied');
select throws_ok($q$select pg_temp.prepare(40,1,'aal1')$q$, '42501',null,'MFA required');
select throws_ok($q$select pg_temp.prepare(40,1,'aal2',-1)$q$, '42501',null,'expired JWT denied');
select throws_ok($q$select pg_temp.prepare(43)$q$, 'P0410',null,'expired intent denied at preparation');
select throws_ok($q$select pg_temp.finish(43)$q$, 'P0410',null,'expired intent denied at finalization');
select throws_ok($q$select pg_temp.finish(40,delivery=>'upload')$q$, 'P0502',null,'unexpected delivery is inconsistent');
select throws_ok($q$select pg_temp.finish(40,cloud=>'other')$q$, 'P0502',null,'unexpected account is inconsistent');
select throws_ok($q$select pg_temp.finish(40,version=>null)$q$, 'P0502',null,'missing version is inconsistent');
select throws_ok($q$select pg_temp.finish(40,resource_type=>'raw')$q$, 'P0502',null,'unexpected resource type is inconsistent');
select throws_ok($q$select pg_temp.finish(40,public_id=>pg_temp.asset_name(41))$q$, 'P0502',null,'unexpected public ID is inconsistent');
select throws_ok($q$select pg_temp.finish(40,asset=>null)$q$, 'P0502',null,'missing Asset ID is inconsistent');
select is((select lifecycle_state from seul.media_assets where id=pg_temp.ident(40)),'awaiting_upload','inconsistent observations do not mutate the intent');
select is(pg_temp.finish(40),'verified','exact limits accepted');
select is(pg_temp.finish(40),'verified','identical replay accepted');
select throws_ok($q$select pg_temp.finish(40,asset=>repeat('c',32))$q$, '55000',null,'replacement Asset ID must never overwrite confirmation');
select throws_ok($q$select pg_temp.finish(40,version=>8)$q$, '55000',null,'unexpected provider version conflicts');
select throws_ok($q$select pg_temp.finish(45)$q$, '23505',null,'another intent cannot reuse the confirmed Asset ID');
select is((select count(*) from seul.admin_audit_events where resource_id=pg_temp.ident(40) and action='confirm_media_upload'),1::bigint,'verification audit is written once');
select is((select reconcile_phase from seul.media_assets where id=pg_temp.ident(40)),'first','confirmation preserves the obligations');
select is(pg_temp.finish(41,asset=>repeat('b',32),bytes=>10000001),'rejected','trusted oversize resource rejected');
select is(pg_temp.finish(41,asset=>repeat('d',32)),'rejected','rejected intention cannot be revived');
select is((select reconcile_phase from seul.media_assets where id=pg_temp.ident(41)),'first','rejection preserves the obligations');
select is((select count(*) from seul.admin_audit_events where resource_id=pg_temp.ident(41) and action='reject_media_upload'),1::bigint,'rejection audit is written once');
update seul.media_assets set reconcile_execution_token=gen_random_uuid(),reconcile_lease_until=reconcile_next_at+interval '1 minute' where id=pg_temp.ident(44);
select throws_ok($q$select pg_temp.finish(44)$q$, '55000',null,'claimed reconciliation blocks confirmation');
update seul.media_assets set lifecycle_state='delete_pending', delete_requested_at=now() where id=pg_temp.ident(45);
select throws_ok($q$select pg_temp.finish(45)$q$, '55000',null,'pending deletion blocks confirmation');
select is(pg_temp.prepare(42,2)->>'state','lookup','active admin can prepare their own intent');
update seul.admin_members set role='operator' where id=pg_temp.ident(12);
select throws_ok($q$select pg_temp.finish(42,2)$q$, '42501',null,'role change after preparation blocks finalization');
update seul.admin_members set role='admin',status='inactive',deactivated_at=now() where id=pg_temp.ident(12);
select throws_ok($q$select pg_temp.finish(42,2)$q$, '42501',null,'deactivation after preparation blocks finalization');
update seul.admin_members set status='active',deactivated_at=null where id=pg_temp.ident(12);
delete from auth.sessions where id=pg_temp.ident(22);
select throws_ok($q$select pg_temp.finish(42,2)$q$, '42501',null,'revocation after preparation blocks finalization');
insert into seul.media_assets(id,provider,provider_account,lifecycle_state,original_public_id,
  issued_by,issuance_key,signing_protocol,signing_key_ref,signing_algorithm,signing_preset,
  signature_issued_at,signature_expires_at,intent_expires_at,reconcile_phase,reconcile_next_at,reconcile_attempts)
select pg_temp.ident(47),provider,provider_account,'awaiting_upload',pg_temp.asset_name(47),
  issued_by,pg_temp.ident(147),signing_protocol,signing_key_ref,signing_algorithm,signing_preset,
  signature_issued_at,signature_expires_at,clock_timestamp()+interval '2 seconds',
  'first',signature_issued_at+interval '2 hours',0
from seul.media_assets where id=pg_temp.ident(40);
select is(pg_temp.prepare(47)->>'state','lookup','short-lived intent is authorized before provider lookup');
do $$ begin perform pg_sleep(2.1); end $$;
select throws_ok($q$select pg_temp.finish(47)$q$, 'P0410',null,'intent expiry between both calls denies finalization');
select is((select lifecycle_state from seul.media_assets where id=pg_temp.ident(47)),
  'awaiting_upload','expiry during external work leaves the intent unchanged');

select * from finish();
rollback;
