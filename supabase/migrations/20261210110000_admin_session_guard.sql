begin;

-- Only a trusted backend may call this with Auth-verified JWT claims.
create function seul.require_current_admin_session(
  verified_subject uuid, verified_session uuid, verified_aal text
) returns uuid
language plpgsql stable security invoker set search_path = pg_catalog
as $$
declare
  member_id uuid;
begin
  if verified_aal is distinct from 'aal2' then
    raise exception 'administrative authorization denied' using errcode = '42501';
  end if;
  select m.id into member_id
  from seul.admin_members m
  join auth.users u on u.id = m.auth_user_id
  join auth.sessions s on s.user_id = u.id
  join auth.mfa_factors f on f.id = s.factor_id and f.user_id = u.id
  where u.id = verified_subject and s.id = verified_session
    and m.status = 'active' and m.mfa_status = 'ready'
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and s.aal = 'aal2' and s.created_at is not null
    and (s.not_after is null or s.not_after > statement_timestamp())
    and (m.sessions_valid_after is null or s.created_at > m.sessions_valid_after)
    and f.factor_type = 'totp' and f.status = 'verified';
  if not found then
    raise exception 'administrative authorization denied' using errcode = '42501';
  end if;
  return member_id;
end;
$$;

revoke all on function seul.require_current_admin_session(uuid, uuid, text)
  from public, anon, authenticated, service_role;

commit;
