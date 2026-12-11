begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(11);

select ok((select bool_and(relrowsecurity) from pg_class where oid in ('seul.admin_members'::regclass,'seul.admin_audit_events'::regclass)), 'both new tables have RLS');

select ok(not exists(select 1 from pg_policy where polrelid in ('seul.admin_members'::regclass,'seul.admin_audit_events'::regclass)), 'no permissive policies');

select throws_ok($sql$set local role authenticated;
  select seul.dispatch_admin_credential(null,null,null,null,null,'session')$sql$,
  '42501', null, 'authenticated cannot invoke the private dispatcher');

select throws_ok($sql$set local role anon; select * from seul.admin_members$sql$, '42501', null, 'anon denied direct admin_members read');

select throws_ok($sql$set local role anon; select * from seul.admin_audit_events$sql$, '42501', null, 'anon denied direct admin_audit_events read');

select throws_ok($sql$set local role authenticated; select * from seul.admin_members$sql$, '42501', null, 'authenticated denied direct admin_members read');

select throws_ok($sql$set local role authenticated; select * from seul.admin_audit_events$sql$, '42501', null, 'authenticated denied direct admin_audit_events read');

select throws_ok($sql$set local role service_role; select * from seul.admin_members$sql$, '42501', null, 'service_role denied direct admin_members read');

select throws_ok($sql$set local role service_role; select * from seul.admin_audit_events$sql$, '42501', null, 'service_role denied direct admin_audit_events read');

insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000013', 'synthetic@example.test', now(), 'operator');

insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('bootstrap',null,'valid','admin_member','ea000000-0000-4000-8000-000000000013','ea000000-0000-4000-8000-000000000021','{}');

grant usage on schema seul to anon, authenticated;
grant select on seul.admin_members, seul.admin_audit_events to anon, authenticated;
create temporary table admin_rls_probe (role_name name, members bigint, events bigint);
grant insert on pg_temp.admin_rls_probe to anon, authenticated;
set local role anon;
insert into pg_temp.admin_rls_probe select current_user,(select count(*) from seul.admin_members),(select count(*) from seul.admin_audit_events);
reset role;
set local role authenticated;
insert into pg_temp.admin_rls_probe select current_user,(select count(*) from seul.admin_members),(select count(*) from seul.admin_audit_events);
reset role;

select ok((select members=0 and events=0 from pg_temp.admin_rls_probe where role_name='anon'), 'anon RLS filters both tables with temporary read grants');

select ok((select members=0 and events=0 from pg_temp.admin_rls_probe where role_name='authenticated'), 'authenticated RLS filters both tables with temporary read grants');

select * from finish();
rollback;
