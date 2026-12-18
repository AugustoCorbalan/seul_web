begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(25);

insert into auth.users(id)
  select ('dc000000-0000-4000-8000-' || lpad(x::text,12,'0'))::uuid from generate_series(1,3) x;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
  select ('dc000000-0000-4000-8000-' || lpad((30+x)::text,12,'0'))::uuid,
    ('dc000000-0000-4000-8000-' || lpad(x::text,12,'0'))::uuid,
    'totp','verified',now(),now() from generate_series(1,3) x;
insert into auth.sessions(id,user_id,factor_id,aal,created_at)
  select ('dc000000-0000-4000-8000-' || lpad((20+x)::text,12,'0'))::uuid,
    ('dc000000-0000-4000-8000-' || lpad(x::text,12,'0'))::uuid,
    ('dc000000-0000-4000-8000-' || lpad((30+x)::text,12,'0'))::uuid,
    'aal2', now() from generate_series(1,3) x;
insert into seul.admin_members(auth_user_id,role,status,activated_at)
  values ('dc000000-0000-4000-8000-000000000001','owner','active',now()),
    ('dc000000-0000-4000-8000-000000000002','admin','active',now()),
    ('dc000000-0000-4000-8000-000000000003','operator','active',now());

create function pg_temp.issue(actor int, attempt int, revision text default 'v1', aal text default 'aal2', age int default 600)
returns jsonb language sql as $$
  select seul.edge_issue_media_fixture(
    ('dc000000-0000-4000-8000-' || lpad(actor::text,12,'0'))::uuid,
    ('dc000000-0000-4000-8000-' || lpad((20+actor)::text,12,'0'))::uuid,
    aal, floor(extract(epoch from clock_timestamp()))::bigint + age,
    ('dc000000-0000-4000-8000-' || lpad((100+attempt)::text,12,'0'))::uuid, revision);
$$;

select throws_ok($q$select pg_temp.issue(3,1)$q$,'42501',null,'operator denied');
select throws_ok($q$select pg_temp.issue(1,1,'v1','aal1')$q$,'42501',null,'MFA required');
select throws_ok($q$select pg_temp.issue(1,1,'v1','aal2',-1)$q$,'42501',null,'expired JWT denied');
select throws_ok($q$select pg_temp.issue(1,1,'real')$q$,'22023',null,'only fixture configuration accepted');
update seul.admin_members set status='inactive', deactivated_at=now()
  where auth_user_id='dc000000-0000-4000-8000-000000000002';
select throws_ok($q$select pg_temp.issue(2,1)$q$,'42501',null,'inactive admin denied');
update seul.admin_members set status='active', deactivated_at=null, sessions_valid_after=clock_timestamp()
  where auth_user_id='dc000000-0000-4000-8000-000000000002';
select throws_ok($q$select pg_temp.issue(2,1)$q$,'42501',null,'session before cutoff denied');
update seul.admin_members set sessions_valid_after=null
  where auth_user_id='dc000000-0000-4000-8000-000000000002';
select ok(not has_function_privilege('seul_admin_edge','seul.ensure_media_signing_fixture_job()','execute'),
  'Edge cannot schedule arbitrary work');

select exists(select from pg_stat_activity where backend_type='pg_cron launcher')
  and current_setting('cron.database_name',true)=current_database() as media_cron_ready
\gset
\if :media_cron_ready
create extension if not exists pg_cron;
create temp table first_media_issue as select pg_temp.issue(1,1) as data;
select ok((select data->>'account'='seul-media-fixture' from first_media_issue),'owner gets synthetic snapshot');
select is(pg_temp.issue(1,1,'v2'),(select data from first_media_issue),'replay returns the persisted preset and timestamp after a configuration change');
select is((select count(*) from seul.media_assets where provider_account='seul-media-fixture'),1::bigint,'lost response and replay do not duplicate the intent');
select is((select count(*) from seul.admin_audit_events where action='authorize_media_upload'),1::bigint,'audit event is unique and transactional');
select ok((select changes='{}'::jsonb from seul.admin_audit_events where action='authorize_media_upload'),'audit stores no signing payload');
select ok((select reconcile_phase='first' and reconcile_next_at=signature_issued_at+interval '2 hours' from seul.media_assets where provider_account='seul-media-fixture'),'2h obligation starts with persistent issuance timestamp for both phases');
select is((select count(*) from cron.job where jobname='seul-media-signing-fixture' and active),1::bigint,'one scheduler is active on successful issuance');
select lives_ok($q$select pg_temp.issue(2,2,'v2')$q$,'active admin can issue');
select is((select signing_preset from seul.media_assets where issuance_key='dc000000-0000-4000-8000-000000000102'),'fixture-preset-v2','new intention uses the new configuration');
select lives_ok($q$select pg_temp.issue(1,x) from generate_series(2,30) x$q$,'owner can reach thirty authorizations');
select throws_ok($q$select pg_temp.issue(1,31)$q$,'P0429',null,'31st distinct authorization denied');
select is(pg_temp.issue(1,1),(select data from first_media_issue),'replay does not use quota at the limit');
insert into seul.media_assets (
  provider, provider_account, lifecycle_state, original_public_id, issued_by, issuance_key,
  signing_protocol, signing_key_ref, signing_algorithm, signing_preset, signature_issued_at,
  signature_expires_at, intent_expires_at, reconcile_phase, reconcile_next_at,
  reconcile_attempts, created_at
)
select 'cloudinary', 'seul-media-fixture', 'awaiting_upload', 'seul/original/' || repeat('b',32),
  m.id, 'dc000000-0000-4000-8000-000000000142', 1, 'fixture-v1', 'sha256', 'fixture-preset-v1',
  t.issued_at, t.issued_at+interval '1 hour', t.issued_at+interval '15 minutes',
  'first', t.issued_at+interval '2 hours', 0, t.issued_at
from seul.admin_members m
cross join lateral (select date_trunc('second',clock_timestamp())-interval '20 minutes' issued_at) t
where m.auth_user_id='dc000000-0000-4000-8000-000000000002';
select throws_ok($q$select pg_temp.issue(2,42)$q$,'55000',null,'expired operational intent cannot be re-signed during provider validity');
select isnt(pg_temp.issue(2,43)->>'publicId','seul/original/' || repeat('b',32),'new key creates a new public ID');
select is((select reconcile_phase from seul.media_assets where issuance_key='dc000000-0000-4000-8000-000000000142'),'first','previous issuance retains its obligation');
select lives_ok($q$select cron.alter_job((select jobid from cron.job where jobname='seul-media-signing-fixture'),active:=false)$q$,'simulate an unavailable scheduler');
select throws_ok($q$select pg_temp.issue(2,33)$q$,'55006',null,'scheduler failure denies issuance');
select is((select count(*) from seul.media_assets where issuance_key='dc000000-0000-4000-8000-000000000133'),0::bigint,'no intent left after scheduler failure');
\else
select throws_ok($q$select pg_temp.issue(1,1)$q$,'55006',null,'missing scheduler fails closed');
select is((select count(*) from seul.media_assets where provider_account='seul-media-fixture'),0::bigint,'no unscheduled intention persisted');
select * from skip(16,'full fixture issuance requires a preloaded pg_cron launcher');
\endif

select * from finish();
rollback;
