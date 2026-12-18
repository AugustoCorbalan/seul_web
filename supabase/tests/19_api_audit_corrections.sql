begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, pg_catalog;
select plan(5);

insert into auth.users(id) values ('db000000-0000-4000-8000-000000000001');
insert into seul.admin_members(id,auth_user_id,role,status,activated_at)
values ('db000000-0000-4000-8000-000000000011','db000000-0000-4000-8000-000000000001','owner','active',now());
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values ('db000000-0000-4000-8000-000000000031','db000000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal,created_at)
values ('db000000-0000-4000-8000-000000000021','db000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000031','aal2',now());

select seul.edge_invite('db000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000021','aal2',
  floor(extract(epoch from clock_timestamp()))::bigint, extract(epoch from clock_timestamp())::bigint+60,
  'db000000-0000-4000-8000-000000000041','db000000-0000-4000-8000-000000000041','audit-retry@example.test','operator');
select seul.prepare_admin_invitation('db000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000041');
select seul.edge_cancel_invitation('db000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000021','aal2',
  floor(extract(epoch from clock_timestamp()))::bigint, extract(epoch from clock_timestamp())::bigint+60,
  'db000000-0000-4000-8000-000000000041','db000000-0000-4000-8000-000000000042');

create function pg_temp.audit_cleanup_fault() returns trigger language plpgsql as
$$ begin raise exception 'injected cleanup failure'; end $$;
create trigger audit_cleanup_fault before delete on seul.admin_members
for each row execute function pg_temp.audit_cleanup_fault();

select throws_ok($q$select seul.edge_reconcile_cancel('db000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000021','aal2',
  floor(extract(epoch from clock_timestamp()))::bigint, extract(epoch from clock_timestamp())::bigint+60,
  'db000000-0000-4000-8000-000000000041','db000000-0000-4000-8000-000000000043')$q$,
  'P0001',null,'retry with another request ID reaches cleanup');
select ok((select status='cancelled' and invitation_proof_hash is null
  from seul.admin_members where id='db000000-0000-4000-8000-000000000041'),
  'cleanup failure preserves revocation');
drop trigger audit_cleanup_fault on seul.admin_members;
select lives_ok($q$select seul.edge_reconcile_cancel('db000000-0000-4000-8000-000000000001','db000000-0000-4000-8000-000000000021','aal2',
  floor(extract(epoch from clock_timestamp()))::bigint, extract(epoch from clock_timestamp())::bigint+60,
  'db000000-0000-4000-8000-000000000041','db000000-0000-4000-8000-000000000043')$q$,
  'another request ID can finish cleanup');
select ok(not exists(select 1 from seul.admin_members where id='db000000-0000-4000-8000-000000000041'),
  'cleanup removes the cancelled membership');
select is((select count(*) from seul.admin_audit_events where action='cancel_invitation'
  and resource_id='db000000-0000-4000-8000-000000000041'),1::bigint,'original cancellation audit is retained exactly once');

select * from finish();
rollback;
