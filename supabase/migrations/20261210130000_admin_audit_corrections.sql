begin;

create or replace function seul.require_current_admin_session(
  verified_subject uuid, verified_session uuid, verified_aal text
) returns uuid
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  member_id uuid;
  evaluated_at timestamptz := clock_timestamp();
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
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= evaluated_at)
    and s.oauth_client_id is null and s.aal = 'aal2' and s.created_at is not null
    and (s.not_after is null or s.not_after > evaluated_at)
    and (m.sessions_valid_after is null or s.created_at > m.sessions_valid_after)
    and f.factor_type = 'totp' and f.status = 'verified';
  if not found then
    raise exception 'administrative authorization denied' using errcode = '42501';
  end if;
  return member_id;
end;
$$;

create function seul.open_admin_mfa_recovery(member_id uuid)
returns table (request_id uuid, started_at timestamptz)
language sql stable security invoker set search_path = pg_catalog
as $$
  select started.request_id, started.occurred_at
  from seul.admin_audit_events started
  where started.resource_type = 'admin_member' and started.resource_id = member_id
    and started.action = 'start_mfa_recovery'
    and not exists (
      select 1 from seul.admin_audit_events completed
      where completed.resource_type = started.resource_type
        and completed.resource_id = started.resource_id
        and completed.request_id = started.request_id
        and completed.action = 'complete_mfa_recovery'
    );
$$;

create or replace function seul.start_admin_mfa_recovery(
  subject_id uuid, session_id uuid, aal text, totp_at bigint,
  target_id uuid, correlation_id uuid, emergency_target_auth uuid default null
) returns void
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
  target seul.admin_members;
  previous seul.admin_audit_events;
  recovery_at timestamptz;
  emergency boolean := emergency_target_auth is not null and subject_id is null
    and session_id is null and aal is null and totp_at is null;
begin
  perform seul.lock_admin_lifecycle();
  if not emergency then
    actor_id := seul.require_recent_admin_owner(subject_id, session_id, aal, totp_at);
    if actor_id = target_id then
      raise exception 'recovery requires a different owner' using errcode = '42501';
    end if;
  end if;
  select * into target from seul.admin_members where id = target_id
    and status = 'active' and auth_user_id is not null;
  if not found then
    raise exception 'active recovery target required' using errcode = '55000';
  end if;
  if emergency and (target.auth_user_id is distinct from emergency_target_auth or target.role <> 'owner' or exists (
    select 1 from seul.admin_members m join auth.users u on u.id = m.auth_user_id
    join auth.mfa_factors f on f.user_id = u.id
    where m.id <> target_id and m.role = 'owner' and m.status = 'active' and m.mfa_status = 'ready'
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= clock_timestamp())
      and f.factor_type = 'totp' and f.status = 'verified'
  )) then
    raise exception 'emergency recovery unavailable' using errcode = '42501';
  end if;
  select * into previous from seul.admin_audit_events where request_id = correlation_id
    and resource_type = 'admin_member' and action = 'start_mfa_recovery';
  if found then
    if previous.resource_id <> target_id or previous.actor_member_id is distinct from actor_id then
      raise exception 'recovery request already used' using errcode = '23505';
    end if;
    return;
  end if;
  if target.mfa_status <> 'ready' then
    raise exception 'recovery already pending' using errcode = '55000';
  end if;
  -- Lock the Auth account before the cutoff and revocation. New logins after
  -- this commit are permitted in Auth but cannot authorize SEÚL.
  perform 1 from auth.users where id = target.auth_user_id and deleted_at is null for update;
  if not found then
    raise exception 'live Auth identity required' using errcode = '55000';
  end if;
  recovery_at := clock_timestamp();
  update seul.admin_members set mfa_status = 'recovery_required',
    sessions_valid_after = greatest(sessions_valid_after, recovery_at)
    where id = target_id;
  delete from auth.sessions where user_id = target.auth_user_id;
  insert into seul.admin_audit_events(actor_member_id, origin, action, resource_type, resource_id, request_id, occurred_at, changes)
  values (actor_id, case when emergency then 'emergency' else 'member' end,
    'start_mfa_recovery', 'admin_member', target_id, correlation_id, recovery_at,
    '{"mfa_status_before":"ready","mfa_status_after":"recovery_required"}');
end;
$$;

create or replace function seul.admin_mfa_recovery_factors(target_id uuid, correlation_id uuid)
returns table(user_id uuid, factor_id uuid)
language sql stable security invoker set search_path = pg_catalog
as $$
  select m.auth_user_id, f.id
  from seul.admin_members m
  join auth.mfa_factors f on f.user_id = m.auth_user_id
  cross join seul.open_admin_mfa_recovery(target_id) recovery
  where m.id = target_id and m.mfa_status = 'recovery_required'
    and recovery.request_id = correlation_id and f.created_at <= recovery.started_at;
$$;

create or replace function seul.complete_admin_mfa_recovery(
  subject_id uuid, session_id uuid, aal text, correlation_id uuid
) returns boolean
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  target seul.admin_members;
  recovery_started_at timestamptz;
begin
  perform seul.lock_admin_lifecycle();
  select * into target from seul.admin_members where auth_user_id = subject_id and status = 'active';
  if not found or aal is distinct from 'aal2' then
    raise exception 'recovery completion denied' using errcode = '42501';
  end if;
  if target.mfa_status = 'ready' and exists (
    select 1 from seul.admin_audit_events where resource_type = 'admin_member'
      and resource_id = target.id and action = 'complete_mfa_recovery' and request_id = correlation_id
  ) then
    return false;
  end if;
  select recovery.started_at into recovery_started_at
  from seul.open_admin_mfa_recovery(target.id) recovery
  where recovery.request_id = correlation_id;
  if target.mfa_status <> 'recovery_required' or recovery_started_at is null
    or exists (select 1 from auth.mfa_factors where user_id = subject_id
      and created_at <= recovery_started_at) then
    raise exception 'recovery completion denied' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.sessions s join auth.mfa_factors f on s.factor_id = f.id
    join auth.users u on u.id = s.user_id
    where s.id = session_id and s.user_id = subject_id and s.aal = 'aal2' and s.oauth_client_id is null
      and s.created_at > target.sessions_valid_after
      and (s.not_after is null or s.not_after > clock_timestamp())
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= clock_timestamp())
      and f.user_id = subject_id and f.factor_type = 'totp' and f.status = 'verified'
      and f.created_at > recovery_started_at
    for share of s, f, u
  ) then
    raise exception 'recovery completion denied' using errcode = '42501';
  end if;
  update seul.admin_members set mfa_status = 'ready' where id = target.id;
  insert into seul.admin_audit_events(origin, action, resource_type, resource_id, request_id, changes)
  values ('system', 'complete_mfa_recovery', 'admin_member', target.id, correlation_id,
    '{"mfa_status_before":"recovery_required","mfa_status_after":"ready"}');
  return true;
end;
$$;

create or replace function seul.issue_admin_invitation_proof(
  actor_auth_id uuid, invitation_id uuid, proof_hash bytea
) returns void
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
  current_hash bytea;
begin
  perform seul.lock_admin_lifecycle();
  actor_id := seul.require_admin_owner(actor_auth_id);
  if proof_hash is null or octet_length(proof_hash) <> 32 then
    raise exception 'invalid invitation proof hash' using errcode = '22023';
  end if;
  select invitation_proof_hash into current_hash
  from seul.admin_members
  where id = invitation_id and status = 'invited' and auth_user_id is not null;
  if not found then
    raise exception 'bound pending invitation required' using errcode = '55000';
  end if;
  if current_hash = proof_hash then return; end if;
  update seul.admin_members set invitation_proof_hash = proof_hash,
    invitation_proof_expires_at = clock_timestamp() + interval '1 hour'
    where id = invitation_id;
  insert into seul.admin_audit_events(actor_member_id, origin, action, resource_type, resource_id, request_id)
  values (actor_id, 'member', 'issue_invitation_proof', 'admin_member', invitation_id, invitation_id);
end;
$$;

create function seul.require_admin_token_expiry(expires_at bigint)
returns void language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  if expires_at is null or expires_at <= extract(epoch from clock_timestamp()) then
    raise exception 'administrative JWT expired' using errcode = '42501';
  end if;
end;
$$;

-- The infrastructure executor supplies claims from the GoTrue-verified JWT.
-- The final check rolls back domain effects if an internal wait exceeded exp.
create function seul.dispatch_admin_credential(
  subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint,
  operation text, target_id uuid default null, correlation_id uuid default null,
  recipient text default null, requested_role text default null,
  identity_id uuid default null, proof_hash bytea default null
) returns jsonb
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  result jsonb;
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  case operation
    when 'session' then
      result := to_jsonb(seul.require_current_admin_session(subject_id, session_id, aal));
    when 'accept_invitation' then
      result := to_jsonb(seul.accept_admin_invitation_with_mfa(subject_id, session_id, aal, target_id, correlation_id, proof_hash));
    when 'start_recovery' then
      perform seul.start_admin_mfa_recovery(subject_id, session_id, aal, totp_at, target_id, correlation_id);
    when 'complete_recovery' then
      result := to_jsonb(seul.complete_admin_mfa_recovery(subject_id, session_id, aal, correlation_id));
    when 'prepare_invitation', 'bind_invitation', 'issue_invitation_proof' then
      result := seul.step_admin_invitation(subject_id, session_id, aal, totp_at, operation, target_id, identity_id, proof_hash);
    when 'invite', 'resend', 'cancel_invitation', 'change_role', 'deactivate', 'reactivate' then
      perform seul.execute_admin_sensitive(subject_id, session_id, aal, totp_at, operation,
        target_id, correlation_id, recipient, requested_role);
    else
      raise exception 'unsupported administrative operation' using errcode = '22023';
  end case;
  perform seul.require_admin_token_expiry(expires_at);
  return result;
end;
$$;

revoke all on function seul.open_admin_mfa_recovery(uuid),
  seul.require_admin_token_expiry(bigint),
  seul.dispatch_admin_credential(uuid, uuid, text, bigint, bigint, text, uuid, uuid, text, text, uuid, bytea)
from public, anon, authenticated, service_role;

commit;
