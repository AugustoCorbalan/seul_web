begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, pg_catalog;
select plan(16);

select ok((select not (rolinherit or rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
  from pg_roles where rolname='seul_admin_edge'), 'connection role cannot elevate');
select ok(not exists(select 1 from pg_auth_members where member='seul_admin_edge'::regrole)
  and not pg_has_role('anon','seul_admin_edge','MEMBER')
  and not pg_has_role('authenticated','seul_admin_edge','MEMBER')
  and not pg_has_role('service_role','seul_admin_edge','MEMBER'), 'no inbound HTTP or outbound memberships');
select ok(has_schema_privilege('seul_admin_edge','seul','USAGE')
  and not has_schema_privilege('seul_admin_edge','seul','CREATE')
  and not has_schema_privilege('seul_admin_edge','auth','USAGE')
  and not has_schema_privilege('seul_admin_edge','api','USAGE')
  and has_schema_privilege('seul_admin_edge','public','USAGE')
  and not has_schema_privilege('seul_admin_edge','public','CREATE,USAGE WITH GRANT OPTION'),
  'public grants baseline usage without object creation or delegation');
-- Effective checks include ownership, PUBLIC and inherited ACLs. The separate
-- membership check also rejects roles reachable only through SET ROLE.
create temporary view exposed_public_relations as select c.relname from pg_class c
  where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m','f')
    and (has_table_privilege('seul_admin_edge',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
      or has_any_column_privilege('seul_admin_edge',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'));
create temporary view exposed_public_sequences as select c.relname from pg_class c
  where c.relnamespace='public'::regnamespace
    and case when c.relkind='S'
      then has_sequence_privilege('seul_admin_edge',c.oid,'USAGE,SELECT,UPDATE')
      else false end;
create temporary view exposed_public_routines as select p.proname from pg_proc p
  where p.pronamespace='public'::regnamespace
    and has_function_privilege('seul_admin_edge',p.oid,'EXECUTE');
select is((select count(*) from exposed_public_relations),0::bigint,'no effective table or column privileges on public relations');
select is((select count(*) from exposed_public_sequences),0::bigint,'no effective privileges on public sequences');
select is((select count(*) from exposed_public_routines),0::bigint,'no effective execute on public functions or procedures');

create table public.audit_acl_column_probe(value integer);
create sequence public.audit_acl_sequence_probe;
create procedure public.audit_acl_routine_probe() language sql as 'select 1';
revoke all on table public.audit_acl_column_probe from public, seul_admin_edge;
revoke all on sequence public.audit_acl_sequence_probe from public, seul_admin_edge;
revoke all on procedure public.audit_acl_routine_probe() from public, seul_admin_edge;
grant select(value) on public.audit_acl_column_probe to seul_admin_edge;
grant usage on sequence public.audit_acl_sequence_probe to public;
grant execute on procedure public.audit_acl_routine_probe() to public;
select ok(exists(select 1 from exposed_public_relations where relname='audit_acl_column_probe'),'detects a column-only grant');
select ok(exists(select 1 from exposed_public_sequences where relname='audit_acl_sequence_probe'),'detects sequence usage received through PUBLIC');
select ok(exists(select 1 from exposed_public_routines where proname='audit_acl_routine_probe'),'detects procedure execute received through PUBLIC');
select ok(not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('auth','seul') and c.relkind in ('r','p','v')
    and (has_table_privilege('seul_admin_edge',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('seul_admin_edge',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))), 'no direct table or column privileges');
select ok((select count(*)=17 and bool_and(prosecdef and proowner='postgres'::regrole
    and proconfig=array['search_path=pg_catalog, pg_temp'])
  from pg_proc where pronamespace='seul'::regnamespace
    and has_function_privilege('seul_admin_edge',oid,'EXECUTE')), 'only fixed definer capabilities are executable');
select ok(not exists(select 1 from pg_proc p cross join lateral
  unnest(array['anon','authenticated','service_role']) as r
  where p.pronamespace='seul'::regnamespace and p.proname like 'edge\_%'
    and has_function_privilege(r::name,p.oid,'EXECUTE')), 'HTTP database roles cannot execute Edge wrappers');
select throws_ok($q$set local role seul_admin_edge;
  select seul.dispatch_admin_credential(null,null,null,null,null,'session')$q$,'42501',null,'dispatcher is private');
select throws_ok($q$set local role seul_admin_edge;
  select seul.finish_admin_invitation_cancellation(null)$q$,'42501',null,'raw cleanup is private');
select throws_ok($q$set local role seul_admin_edge;
  select seul.edge_self(null,null,null,null,0)$q$,'42501',null,'expired credentials denied even for self');
select is((select count(*) from pg_proc where pronamespace='api'::regnamespace),4::bigint,'no new PostgREST contracts');
select * from finish();
rollback;
