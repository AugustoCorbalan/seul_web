begin;

create schema seul;
revoke all on schema seul from public, anon, authenticated, service_role;

-- Global EXECUTE defaults cannot be removed by a schema-specific REVOKE.
-- Scope the global change to the migration owner in this database.
alter default privileges revoke execute on functions from public, anon, authenticated, service_role;
alter default privileges in schema seul revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema seul revoke all on sequences from public, anon, authenticated, service_role;

create function seul.set_updated_at() returns trigger
language plpgsql security invoker
set search_path = pg_catalog
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

revoke all on function seul.set_updated_at() from public, anon, authenticated, service_role;
commit;
