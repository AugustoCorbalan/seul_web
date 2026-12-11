begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, pg_catalog;
select plan(12);

select has_schema('api');
select ok(not exists(select 1 from pg_proc where pronamespace = 'api'::regnamespace
  and proname not in ('list_products','get_product','list_categories','list_collections')),
  'only the public catalog contracts are present');
select is((select pg_get_userbyid(nspowner)::text from pg_namespace where nspname = 'api'),
  'postgres', 'only the migration owner manages API objects');
select ok(has_schema_privilege('anon','api','USAGE') and has_schema_privilege('authenticated','api','USAGE')
  and not has_schema_privilege('service_role','api','USAGE'), 'schema usage is scoped to client roles');
select ok(not exists(select 1 from unnest(array['anon','authenticated','service_role']) r
    where has_schema_privilege(r::name,'api','CREATE'))
  and not exists(select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname = 'api' and a.grantee = 0), 'ordinary roles and PUBLIC cannot create objects');

create function api.boundary_probe() returns text language sql security invoker
  set search_path = pg_catalog as $$ select 'synthetic'::text $$;
create table api.boundary_probe_table (id integer);
create view api.boundary_probe_view as select id from api.boundary_probe_table;
create sequence api.boundary_probe_seq;

select ok(not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.oid = 'api.boundary_probe()'::regprocedure and a.grantee = 0), 'new function has no implicit PUBLIC EXECUTE');
select ok(not exists(select 1 from unnest(array['anon','authenticated','service_role']) r
  where has_function_privilege(r::name,'api.boundary_probe()','EXECUTE')
    or has_table_privilege(r::name,'api.boundary_probe_table','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or has_table_privilege(r::name,'api.boundary_probe_view','SELECT,INSERT,UPDATE,DELETE')
    or has_sequence_privilege(r::name,'api.boundary_probe_seq','USAGE,SELECT,UPDATE')), 'new objects have no effective grants to API roles');
select ok(not exists(select 1 from pg_class c cross join lateral aclexplode(coalesce(c.relacl,
  acldefault(case when c.relkind = 'S' then 's'::"char" else 'r'::"char" end,c.relowner))) a
  where c.relnamespace = 'api'::regnamespace and a.grantee = 0), 'new relations have no PUBLIC grants');

grant execute on function api.boundary_probe() to anon;
create temporary table boundary_result (value text);
grant insert on boundary_result to anon;
set local role anon;
insert into boundary_result values (api.boundary_probe());
reset role;
select is((select value from boundary_result), 'synthetic', 'explicit grant permits the invoker contract');
select ok(not has_function_privilege('authenticated','api.boundary_probe()','EXECUTE')
  and not has_function_privilege('service_role','api.boundary_probe()','EXECUTE'), 'grant is limited to the named role');
revoke execute on function api.boundary_probe() from anon;
select throws_ok($q$set local role anon; select api.boundary_probe()$q$, '42501', null, 'revocation closes the contract');
select ok(not exists(select 1 from unnest(array['anon','authenticated','service_role']) r
  where has_schema_privilege(r::name,'seul','USAGE')
     or has_function_privilege(r::name,'seul.dispatch_admin_credential(uuid,uuid,text,bigint,bigint,text,uuid,uuid,text,text,uuid,bytea)','EXECUTE')),
  'private administrative dispatcher remains unavailable to API roles');

select * from finish();
rollback;
