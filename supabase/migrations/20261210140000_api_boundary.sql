begin;

-- Migrations create objects as postgres, whose database-wide default EXECUTE
-- was revoked in F2.1. Schema-specific defaults cannot override a global grant.
create schema api authorization postgres;
revoke all on schema api from public, anon, authenticated, service_role;
grant usage on schema api to anon, authenticated;

alter default privileges for role postgres in schema api
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema api
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema api
  revoke execute on functions from public, anon, authenticated, service_role;

commit;
