begin;

create function seul.admin_totp_is_recent(totp_at bigint, now_epoch numeric) returns boolean
language sql immutable security invoker set search_path = pg_catalog
as $$ select coalesce(now_epoch - totp_at between 0 and 600, false) $$;

create function seul.require_recent_admin_owner(
  subject_id uuid, session_id uuid, aal text, totp_at bigint
) returns uuid
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
  now_epoch numeric;
begin
  perform seul.lock_admin_lifecycle();
  perform 1 from auth.sessions s
    join auth.users u on u.id = s.user_id
    join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id
    where s.id = session_id and s.user_id = subject_id
    for share of s, u, f;
  if not found then
    raise exception 'administrative authorization denied' using errcode = '42501';
  end if;
  actor_id := seul.require_current_admin_session(subject_id, session_id, aal);
  now_epoch := extract(epoch from clock_timestamp());
  if not seul.admin_totp_is_recent(totp_at, now_epoch) or exists (
    select 1 from auth.sessions s where s.id = session_id
      and (s.oauth_client_id is not null or totp_at < floor(extract(epoch from s.created_at)))
  ) then
    raise exception 'recent TOTP verification required' using errcode = '42501';
  end if;
  if not exists (select 1 from seul.admin_members where id = actor_id and role = 'owner') then
    raise exception 'active owner required' using errcode = '42501';
  end if;
  return actor_id;
end;
$$;

create function seul.start_emergency_admin_mfa_recovery(
  target_id uuid, verified_target_auth_id uuid, correlation_id uuid
) returns void
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  perform seul.lock_admin_lifecycle();
  if not exists (select 1 from seul.admin_members
    where id = target_id and auth_user_id = verified_target_auth_id and role = 'owner') then
    raise exception 'verified emergency target required' using errcode = '42501';
  end if;
  perform seul.start_admin_mfa_recovery(null, null, null, null, target_id, correlation_id, verified_target_auth_id);
end;
$$;

-- Recheck authority before each committed provisioning step, including the
-- writes after a provider request. No network is performed within the lock.
create function seul.step_admin_invitation(
  subject_id uuid, session_id uuid, aal text, totp_at bigint,
  operation text, target_id uuid, identity_id uuid default null, proof_hash bytea default null
) returns jsonb
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  perform seul.require_recent_admin_owner(subject_id, session_id, aal, totp_at);
  case operation
    when 'prepare_invitation' then
      return (select to_jsonb(p) from seul.prepare_admin_invitation(subject_id, target_id) p);
    when 'bind_invitation' then
      return to_jsonb(seul.change_admin_member(subject_id, target_id, 'bind_invitation', target_id, null, identity_id));
    when 'issue_invitation_proof' then
      perform seul.issue_admin_invitation_proof(subject_id, target_id, proof_hash);
      return null;
    else
      raise exception 'unsupported invitation step' using errcode = '22023';
  end case;
end;
$$;

-- Parameters identifying the caller and TOTP evidence come only from the verified JWT.
create function seul.execute_admin_sensitive(
  subject_id uuid, session_id uuid, aal text, totp_at bigint,
  operation text, target_id uuid, request_id uuid,
  recipient text default null, requested_role text default null
) returns void
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  perform seul.require_recent_admin_owner(subject_id, session_id, aal, totp_at);
  case operation
    when 'invite' then
      perform seul.register_admin_invitation(subject_id, recipient, requested_role, target_id);
    when 'resend' then
      perform seul.prepare_admin_invitation(subject_id, target_id);
    when 'cancel_invitation', 'change_role', 'deactivate', 'reactivate' then
      perform seul.change_admin_member(subject_id, target_id, operation, request_id, requested_role);
    else
      raise exception 'unsupported administrative operation' using errcode = '22023';
  end case;
end;
$$;

create function seul.accept_admin_invitation_with_mfa(
  subject_id uuid, session_id uuid, aal text, target_id uuid, correlation_id uuid, proof_hash bytea
) returns boolean
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  perform seul.lock_admin_lifecycle();
  if aal is distinct from 'aal2' then
    raise exception 'invitation requires verified TOTP' using errcode = '42501';
  end if;
  perform 1 from auth.sessions s
    join auth.users u on u.id = s.user_id
    join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id
    where s.id = session_id and s.user_id = subject_id and s.aal = 'aal2' and s.oauth_client_id is null
      and s.created_at is not null and (s.not_after is null or s.not_after > clock_timestamp())
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= clock_timestamp())
      and f.factor_type = 'totp' and f.status = 'verified'
    for share of s, u, f;
  if not found then
    raise exception 'invitation requires verified TOTP' using errcode = '42501';
  end if;
  return seul.change_admin_member(subject_id, target_id, 'accept_invitation', correlation_id, null, null, proof_hash);
end;
$$;

create unique index admin_mfa_recovery_request_idx on seul.admin_audit_events(request_id, action)
  where resource_type = 'admin_member' and action in ('start_mfa_recovery', 'complete_mfa_recovery');

create function seul.start_admin_mfa_recovery(
  subject_id uuid, session_id uuid, aal text, totp_at bigint,
  target_id uuid, correlation_id uuid, emergency_target_auth uuid default null
) returns void
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
  target seul.admin_members;
  previous seul.admin_audit_events;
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
  update seul.admin_members set mfa_status = 'recovery_required',
    sessions_valid_after = greatest(sessions_valid_after, clock_timestamp())
    where id = target_id;
  delete from auth.sessions where user_id = target.auth_user_id;
  insert into seul.admin_audit_events(actor_member_id, origin, action, resource_type, resource_id, request_id, changes)
  values (actor_id, case when emergency then 'emergency' else 'member' end,
    'start_mfa_recovery', 'admin_member', target_id, correlation_id,
    '{"mfa_status_before":"ready","mfa_status_after":"recovery_required"}');
end;
$$;

-- A trusted worker uses these immutable factor IDs with GoTrue Admin Delete Factor.
-- Retrying an already deleted factor is safe. A newer recovery cannot yield IDs
-- under an older correlation because only the latest start is eligible.
create function seul.admin_mfa_recovery_factors(target_id uuid, correlation_id uuid)
returns table(user_id uuid, factor_id uuid)
language sql stable security invoker set search_path = pg_catalog
as $$
  select m.auth_user_id, f.id
  from seul.admin_members m join auth.mfa_factors f on f.user_id = m.auth_user_id
  where m.id = target_id and m.mfa_status = 'recovery_required'
    and f.created_at <= m.sessions_valid_after
    and correlation_id = (
      select e.request_id from seul.admin_audit_events e where e.resource_type = 'admin_member'
        and e.resource_id = target_id and e.action = 'start_mfa_recovery'
      order by e.occurred_at desc, e.id desc limit 1
    );
$$;

create function seul.complete_admin_mfa_recovery(
  subject_id uuid, session_id uuid, aal text, correlation_id uuid
) returns boolean
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  target seul.admin_members;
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
  if target.mfa_status <> 'recovery_required'
    or correlation_id is distinct from (
      select e.request_id from seul.admin_audit_events e where e.resource_type = 'admin_member'
        and e.resource_id = target.id and e.action = 'start_mfa_recovery'
      order by e.occurred_at desc, e.id desc limit 1
    )
    or exists (select 1 from auth.mfa_factors where user_id = subject_id
      and created_at <= target.sessions_valid_after) then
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
      and f.created_at > target.sessions_valid_after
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

revoke all on function seul.admin_totp_is_recent(bigint, numeric),
  seul.require_recent_admin_owner(uuid, uuid, text, bigint),
  seul.start_emergency_admin_mfa_recovery(uuid, uuid, uuid),
  seul.step_admin_invitation(uuid, uuid, text, bigint, text, uuid, uuid, bytea),
  seul.execute_admin_sensitive(uuid, uuid, text, bigint, text, uuid, uuid, text, text),
  seul.accept_admin_invitation_with_mfa(uuid, uuid, text, uuid, uuid, bytea),
  seul.start_admin_mfa_recovery(uuid, uuid, text, bigint, uuid, uuid, uuid),
  seul.admin_mfa_recovery_factors(uuid, uuid),
  seul.complete_admin_mfa_recovery(uuid, uuid, text, uuid)
from public, anon, authenticated, service_role;

commit;
