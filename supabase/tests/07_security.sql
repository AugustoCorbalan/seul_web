begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(12);

select ok(not exists(select 1 from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
    where n.nspname='seul' and a.grantee=0)
  and not exists(select 1 from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
    where c.relnamespace='seul'::regnamespace and c.relkind in ('r','v') and a.grantee=0)
  and not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.pronamespace='seul'::regnamespace and a.grantee=0), 'PUBLIC has no access to schema, relations or functions');

create table seul.default_acl_probe (id bigint generated always as identity);
create function seul.default_acl_probe() returns integer language sql as 'select 1';

select ok(not has_schema_privilege('anon','seul','USAGE,CREATE')
  and not exists(select 1 from pg_class where relnamespace='seul'::regnamespace and relkind in ('r','v')
    and has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  and not exists(select 1 from pg_proc where pronamespace='seul'::regnamespace and has_function_privilege('anon',oid,'EXECUTE'))
  and not has_sequence_privilege('anon','seul.default_acl_probe_id_seq','USAGE,SELECT,UPDATE'), 'anon lacks schema, table, view, function and sequence privileges');

select throws_ok($sql$set local role anon; select * from seul.products$sql$, '42501', null, 'anon denied direct access');

select throws_ok($sql$set local role anon; select * from seul.variant_effective_prices$sql$, '42501', null, 'anon denied private view');

select ok(not has_schema_privilege('authenticated','seul','USAGE,CREATE')
  and not exists(select 1 from pg_class where relnamespace='seul'::regnamespace and relkind in ('r','v')
    and has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  and not exists(select 1 from pg_proc where pronamespace='seul'::regnamespace and has_function_privilege('authenticated',oid,'EXECUTE'))
  and not has_sequence_privilege('authenticated','seul.default_acl_probe_id_seq','USAGE,SELECT,UPDATE'), 'authenticated lacks schema, table, view, function and sequence privileges');

select throws_ok($sql$set local role authenticated; select * from seul.products$sql$, '42501', null, 'authenticated denied direct access');

select throws_ok($sql$set local role authenticated; select * from seul.variant_effective_prices$sql$, '42501', null, 'authenticated denied private view');

select ok(not has_schema_privilege('service_role','seul','USAGE,CREATE')
  and not exists(select 1 from pg_class where relnamespace='seul'::regnamespace and relkind in ('r','v')
    and has_table_privilege('service_role',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  and not exists(select 1 from pg_proc where pronamespace='seul'::regnamespace and has_function_privilege('service_role',oid,'EXECUTE'))
  and not has_sequence_privilege('service_role','seul.default_acl_probe_id_seq','USAGE,SELECT,UPDATE'), 'service_role lacks schema, table, view, function and sequence privileges');

select throws_ok($sql$set local role service_role; select * from seul.products$sql$, '42501', null, 'service_role denied direct access');

select throws_ok($sql$set local role service_role; select * from seul.variant_effective_prices$sql$, '42501', null, 'service_role denied private view');

grant usage on schema seul to anon, authenticated;
grant select on seul.products to anon, authenticated;
create temporary table rls_counts (role_name name, visible integer);
grant insert on pg_temp.rls_counts to anon, authenticated;

set local role anon;
insert into pg_temp.rls_counts select current_user, count(*) from seul.products;
reset role;

set local role authenticated;
insert into pg_temp.rls_counts select current_user, count(*) from seul.products;
reset role;

select is((select visible from pg_temp.rls_counts where role_name='anon'), 0, 'RLS hides product from anon even with read grants');
select is((select visible from pg_temp.rls_counts where role_name='authenticated'), 0, 'RLS hides product from authenticated even with read grants');

select * from finish();
rollback;
