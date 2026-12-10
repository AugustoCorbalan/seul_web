begin;

-- Set before contacting Auth. A timed-out request can still create an identity.
alter table seul.admin_members
  add column invitation_auth_started_at timestamptz,
  add column invitation_proof_hash bytea,
  add column invitation_proof_expires_at timestamptz,
  add constraint admin_invitation_proof_state check (
    (invitation_proof_hash is null and invitation_proof_expires_at is null)
    or (status = 'invited' and auth_user_id is not null
        and invitation_proof_hash is not null and octet_length(invitation_proof_hash) = 32
        and invitation_proof_expires_at is not null)
  );

create function seul.lock_admin_lifecycle() returns void
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'administrative lifecycle requires READ COMMITTED' using errcode = '0A000';
  end if;
  perform pg_advisory_xact_lock(1936029036, 1);
end;
$$;

-- Fence the actual Auth write, even if a request arrives after cancellation.
create function seul.guard_invited_auth_identity() returns trigger
language plpgsql volatile security definer set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE' then
    if old.raw_app_meta_data ? 'seul_invitation_id'
       and not coalesce(new.raw_app_meta_data ? 'seul_invitation_id', false) then
      new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
        || jsonb_build_object('seul_invitation_id', old.raw_app_meta_data ->> 'seul_invitation_id');
    elsif (old.raw_app_meta_data ->> 'seul_invitation_id') is distinct from
          (new.raw_app_meta_data ->> 'seul_invitation_id') then
      raise exception 'invitation provenance is immutable' using errcode = '42501';
    end if;
  elsif new.raw_app_meta_data ? 'seul_invitation_id' or exists (
    select 1 from seul.admin_audit_events where resource_type = 'admin_member'
      and resource_id = new.id and action = 'register_invitation'
  ) then
    perform seul.lock_admin_lifecycle();
    if (new.raw_app_meta_data ? 'seul_invitation_id'
        and (new.raw_app_meta_data ->> 'seul_invitation_id') is distinct from new.id::text)
       or not exists (select 1 from seul.admin_members
         where id = new.id and status = 'invited' and invitation_auth_started_at is not null
           and auth_user_id is null and invitation_email = lower(btrim(new.email))) then
      raise exception 'pending invitation required to provision Auth identity' using errcode = '42501';
    end if;
    -- GoTrue applies caller app_metadata in a later UPDATE during /admin/users.
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('seul_invitation_id', new.id::text);
  end if;
  return new;
end;
$$;

create trigger seul_guard_invited_auth_identity
before insert or update of raw_app_meta_data on auth.users
for each row execute function seul.guard_invited_auth_identity();

create function seul.require_admin_owner(actor_auth_id uuid) returns uuid
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
begin
  select id into actor_id from seul.admin_members
    where auth_user_id = actor_auth_id and status = 'active' and role = 'owner'
      and mfa_status = 'ready';
  if not found then
    raise exception 'active owner required' using errcode = '42501';
  end if;
  return actor_id;
end;
$$;

create function seul.bootstrap_admin_owner(identity_id uuid, correlation_id uuid) returns uuid
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  member_id uuid;
begin
  perform seul.lock_admin_lifecycle();
  if exists (select 1 from seul.admin_members)
     or exists (select 1 from seul.admin_audit_events
                where origin = 'bootstrap' and action = 'bootstrap_owner') then
    raise exception 'administrative lifecycle already initialized' using errcode = '55000';
  end if;
  if not exists (select 1 from auth.users where id = identity_id and email_confirmed_at is not null
                 and deleted_at is null) then
    raise exception 'confirmed Auth identity required' using errcode = '22023';
  end if;
  insert into seul.admin_members (auth_user_id, role, status, activated_at)
    values (identity_id, 'owner', 'active', clock_timestamp()) returning id into member_id;
  insert into seul.admin_audit_events (origin, action, resource_type, resource_id, request_id, changes)
    values ('bootstrap', 'bootstrap_owner', 'admin_member', member_id, correlation_id,
            '{"role_after":"owner","status_after":"active"}');
  return member_id;
end;
$$;

create function seul.register_admin_invitation(
  actor_auth_id uuid, recipient text, requested_role text, invitation_id uuid
) returns uuid
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
  normalized_email text := lower(btrim(recipient));
  prior seul.admin_members;
begin
  perform seul.lock_admin_lifecycle();
  actor_id := seul.require_admin_owner(actor_auth_id);
  if normalized_email is null or requested_role is null
     or requested_role not in ('owner', 'admin', 'operator') or invitation_id is null then
    raise exception 'invalid invitation arguments' using errcode = '22023';
  end if;
  select * into prior from seul.admin_members where id = invitation_id;
  if found then
    if prior.status = 'invited' and prior.invited_by_member_id = actor_id and prior.invitation_email = normalized_email
       and exists (select 1 from seul.admin_audit_events
                  where action = 'register_invitation' and resource_id = invitation_id
                    and changes ->> 'role_after' = requested_role) then
      return prior.id;
    end if;
    raise exception 'invitation id already in use' using errcode = '23505';
  end if;
  if exists (select 1 from seul.admin_audit_events
             where resource_type = 'admin_member' and resource_id = invitation_id) then
    raise exception 'invitation id already in use' using errcode = '23505';
  end if;
  if exists (select 1 from auth.users where id = invitation_id) then
    raise exception 'invitation id collides with Auth identity' using errcode = '23505';
  end if;
  if exists (select 1 from auth.users u join seul.admin_members m on m.auth_user_id = u.id
             where lower(btrim(u.email)) = normalized_email and u.deleted_at is null) then
    raise exception 'recipient already has an administrative membership' using errcode = '55000';
  end if;
  insert into seul.admin_members (id, invitation_email, invited_by_member_id, invited_at, role)
    values (invitation_id, normalized_email, actor_id, clock_timestamp(), requested_role);
  insert into seul.admin_audit_events (actor_member_id, origin, action, resource_type, resource_id, request_id, changes)
    values (actor_id, 'member', 'register_invitation', 'admin_member', invitation_id, invitation_id,
            jsonb_build_object('role_after', requested_role, 'status_after', 'invited'));
  return invitation_id;
end;
$$;

create function seul.prepare_admin_invitation(actor_auth_id uuid, invitation_id uuid)
returns table (recipient text, identity_id uuid, confirmed boolean)
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  target seul.admin_members;
  identity auth.users;
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_owner(actor_auth_id);
  select * into target from seul.admin_members where id = invitation_id and status = 'invited';
  if not found then
    raise exception 'pending invitation required' using errcode = '55000';
  end if;
  select * into identity from auth.users
    where lower(btrim(email)) = target.invitation_email and deleted_at is null;
  if (target.auth_user_id is not null and target.auth_user_id is distinct from identity.id)
     or (identity.id is not null and identity.email_confirmed_at is null and identity.id <> invitation_id)
     or (select count(*) from auth.users
         where lower(btrim(email)) = target.invitation_email and deleted_at is null) > 1 then
    raise exception 'recipient identity requires reconciliation' using errcode = '42501';
  end if;
  update seul.admin_members set invitation_auth_started_at = clock_timestamp()
    where id = invitation_id and invitation_auth_started_at is null;
  return query select target.invitation_email, identity.id, identity.email_confirmed_at is not null;
end;
$$;

create function seul.issue_admin_invitation_proof(actor_auth_id uuid, invitation_id uuid, proof_hash bytea)
returns void language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_owner(actor_auth_id);
  if proof_hash is null or octet_length(proof_hash) <> 32 then
    raise exception 'invalid invitation proof hash' using errcode = '22023';
  end if;
  update seul.admin_members set invitation_proof_hash = proof_hash,
      invitation_proof_expires_at = clock_timestamp() + interval '1 hour'
    where id = invitation_id and status = 'invited' and auth_user_id is not null;
  if not found then
    raise exception 'bound pending invitation required' using errcode = '55000';
  end if;
end;
$$;

-- The lifecycle lock and the user row fence new user foreign keys during inspection.
create function seul.finish_admin_invitation_cancellation(invitation_id uuid)
returns boolean language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  account auth.users;
  recipient text;
  dependency record;
  linked boolean;
begin
  perform seul.lock_admin_lifecycle();
  if not exists (select 1 from seul.admin_audit_events where resource_type = 'admin_member'
    and resource_id = invitation_id and action = 'cancel_invitation') then
    raise exception 'cancelled invitation required for cleanup' using errcode = '55000';
  end if;
  delete from seul.admin_members where id = invitation_id and status = 'cancelled'
    returning invitation_email into recipient;
  if not found then return false; end if;

  lock table auth.users, auth.sessions, auth.identities, auth.one_time_tokens,
    auth.refresh_tokens, auth.mfa_amr_claims in row exclusive mode;
  select * into account from auth.users where id = invitation_id for update;
  if not found or (account.raw_app_meta_data ->> 'seul_invitation_id') is distinct from invitation_id::text
     or lower(btrim(account.email)) is distinct from recipient
     or account.deleted_at is not null or nullif(account.phone, '') is not null
     or nullif(account.encrypted_password, '') is not null
     or account.raw_app_meta_data - array['provider', 'providers', 'seul_invitation_id'] <> '{}'::jsonb then
    return true;
  end if;

  perform 1 from auth.identities where user_id = account.id for update;
  perform 1 from auth.sessions where user_id = account.id for update;
  if (select count(*) from auth.identities where user_id = account.id) <> 1
     or exists (select 1 from auth.identities where user_id = account.id and provider <> 'email')
     or exists (select 1 from auth.sessions where user_id = account.id and oauth_client_id is not null) then
    return true;
  end if;

  if exists (select 1 from pg_constraint
     where contype = 'f' and confrelid in (
       'auth.sessions'::regclass, 'auth.identities'::regclass, 'auth.one_time_tokens'::regclass,
       'auth.refresh_tokens'::regclass, 'auth.mfa_amr_claims'::regclass)
       and (confrelid <> 'auth.sessions'::regclass or confdeltype <> 'c'
            or conrelid not in ('auth.refresh_tokens'::regclass, 'auth.mfa_amr_claims'::regclass))) then
    return true;
  end if;
  for dependency in
    select c.conrelid::regclass as relation, a.attname as column_name, cardinality(c.conkey) as key_count
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and (c.confdeltype <> 'c' or c.conrelid not in (
        'auth.sessions'::regclass, 'auth.identities'::regclass, 'auth.one_time_tokens'::regclass))
  loop
    if dependency.key_count <> 1 then return true; end if;
    execute format('select exists (select 1 from %s where %I = $1)', dependency.relation, dependency.column_name)
      into linked using account.id;
    if linked then return true; end if;
  end loop;

  -- Storage ownership is not always a foreign key.
  lock table storage.buckets, storage.objects in share mode;
  if exists (select 1 from storage.buckets where owner = account.id or owner_id = account.id::text)
     or exists (select 1 from storage.objects where owner = account.id or owner_id = account.id::text) then
    return true;
  end if;
  delete from auth.users where id = account.id;
  return true;
end;
$$;

create function seul.reconcile_admin_invitation_cancellations(batch_size integer default 20)
returns table (invitation_id uuid, failure_sqlstate text)
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  if batch_size is null or batch_size not between 1 and 100 then
    raise exception 'invalid cancellation reconciliation batch size' using errcode = '22023';
  end if;
  perform seul.lock_admin_lifecycle();
  for invitation_id in select id from seul.admin_members where status = 'cancelled'
                       order by cancelled_at, id limit batch_size
  loop
    failure_sqlstate := null;
    begin
      perform seul.finish_admin_invitation_cancellation(invitation_id);
    exception when others then
      failure_sqlstate := sqlstate;
    end;
    return next;
  end loop;
end;
$$;

create unique index admin_audit_lifecycle_request_idx
on seul.admin_audit_events (request_id, action)
where resource_type = 'admin_member' and action in (
  'bind_invitation', 'accept_invitation', 'cancel_invitation', 'change_role', 'deactivate', 'reactivate'
);

-- Plain UUIDs here are assertions of the trusted caller, never browser credentials.
create function seul.change_admin_member(
  actor_auth_id uuid, member_id uuid, operation text, correlation_id uuid,
  requested_role text default null, invited_identity_id uuid default null, acceptance_proof_hash bytea default null
) returns boolean
language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  actor_id uuid;
  target seul.admin_members;
  previous_event seul.admin_audit_events;
  audit_changes jsonb := '{}';
  event_origin text := 'member';
begin
  perform seul.lock_admin_lifecycle();
  if operation is null or operation not in (
    'bind_invitation', 'accept_invitation', 'cancel_invitation', 'change_role', 'deactivate', 'reactivate'
  ) or correlation_id is null
    or (operation = 'change_role') <> (requested_role is not null)
    or (operation = 'bind_invitation') <> (invited_identity_id is not null)
    or (operation <> 'accept_invitation' and acceptance_proof_hash is not null) then
    raise exception 'invalid lifecycle arguments' using errcode = '22023';
  end if;
  if operation = 'accept_invitation' then
    event_origin := 'system';
  else
    actor_id := seul.require_admin_owner(actor_auth_id);
  end if;
  select * into target from seul.admin_members where id = member_id;
  if not found and operation <> 'cancel_invitation' then
    raise exception 'administrative member not found' using errcode = 'P0002';
  end if;
  if operation = 'accept_invitation' and
     (actor_auth_id is null or actor_auth_id is distinct from target.auth_user_id) then
    raise exception 'invited identity required' using errcode = '42501';
  end if;
  select * into previous_event from seul.admin_audit_events
    where request_id = correlation_id and action = operation and resource_type = 'admin_member';
  if found then
    if previous_event.resource_id = member_id
       and previous_event.actor_member_id is not distinct from actor_id
       and previous_event.changes ->> 'role_after' is not distinct from requested_role
       and (operation <> 'bind_invitation' or target.auth_user_id = invited_identity_id) then
      return false;
    end if;
    raise exception 'operation id already in use' using errcode = '23505';
  end if;
  if target.id is null then
    if exists (
      select 1 from seul.admin_audit_events
      where resource_type = 'admin_member' and resource_id = member_id and action = 'cancel_invitation'
    ) then
      return false;
    end if;
    raise exception 'administrative member not found' using errcode = 'P0002';
  end if;

  if operation in ('deactivate', 'change_role') and target.status = 'active' and target.role = 'owner'
     and requested_role is distinct from 'owner'
     and not exists (select 1 from seul.admin_members
                     where role = 'owner' and status = 'active' and id <> member_id) then
    raise exception 'cannot remove the last active owner' using errcode = '23514';
  end if;

  case operation
    when 'bind_invitation' then
      if target.status <> 'invited' then
        raise exception 'pending invitation required' using errcode = '55000';
      end if;
      if target.auth_user_id = invited_identity_id then return false; end if;
      if target.auth_user_id is not null or not exists (
        select 1 from auth.users
        where id = invited_identity_id and deleted_at is null
          and lower(btrim(email)) = target.invitation_email
          and (email_confirmed_at is not null or (id = member_id and raw_app_meta_data ->> 'seul_invitation_id' = member_id::text))
          and (select count(*) from auth.users u
               where lower(btrim(u.email)) = target.invitation_email and u.deleted_at is null) = 1
      ) then
        raise exception 'verified provider correlation required' using errcode = '42501';
      end if;
      update seul.admin_members set auth_user_id = invited_identity_id where id = member_id;
    when 'accept_invitation' then
      if target.status <> 'invited' or not exists (
        select 1 from auth.users
        where id = actor_auth_id and deleted_at is null and email_confirmed_at is not null
          and lower(btrim(email)) = target.invitation_email
      ) then
        raise exception 'confirmed pending invitation required' using errcode = '55000';
      end if;
      if acceptance_proof_hash is null or octet_length(acceptance_proof_hash) <> 32
         or target.invitation_proof_hash is null or target.invitation_proof_expires_at <= clock_timestamp()
         or target.invitation_proof_hash <> acceptance_proof_hash then
        raise exception 'valid unconsumed invitation proof required' using errcode = '42501';
      end if;
      update seul.admin_members set status = 'active', activated_at = clock_timestamp(),
        invitation_proof_hash = null, invitation_proof_expires_at = null where id = member_id;
      audit_changes := '{"status_before":"invited","status_after":"active"}';
    when 'cancel_invitation' then
      if target.status = 'cancelled' then return false; end if;
      if target.status <> 'invited' then
        raise exception 'pending invitation required' using errcode = '55000';
      end if;
      if target.invitation_auth_started_at is null and target.auth_user_id is null
         and not exists (select 1 from auth.users
                         where raw_app_meta_data ->> 'seul_invitation_id' = member_id::text) then
        delete from seul.admin_members where id = member_id;
      else
        update seul.admin_members set status = 'cancelled', cancelled_at = clock_timestamp(),
          invitation_proof_hash = null, invitation_proof_expires_at = null where id = member_id;
      end if;
      audit_changes := '{"status_before":"invited","status_after":"cancelled"}';
    when 'change_role' then
      if target.status not in ('active', 'inactive') or requested_role not in ('owner', 'admin', 'operator') then
        raise exception 'invalid target or role' using errcode = '22023';
      end if;
      if target.role = requested_role then return false; end if;
      update seul.admin_members set role = requested_role where id = member_id;
      audit_changes := jsonb_build_object('role_before', target.role, 'role_after', requested_role);
    when 'deactivate' then
      if target.status = 'inactive' then return false; end if;
      if target.status <> 'active' then
        raise exception 'active membership required' using errcode = '55000';
      end if;
      update seul.admin_members set status = 'inactive', deactivated_at = clock_timestamp(),
          sessions_valid_after = greatest(sessions_valid_after, clock_timestamp()) where id = member_id;
      audit_changes := '{"status_before":"active","status_after":"inactive"}';
    when 'reactivate' then
      if target.status = 'active' then return false; end if;
      if target.status <> 'inactive' then
        raise exception 'inactive membership required' using errcode = '55000';
      end if;
      if not exists (select 1 from auth.users where id = target.auth_user_id and deleted_at is null) then
        raise exception 'valid Auth identity required' using errcode = '55000';
      end if;
      update seul.admin_members set status = 'active', deactivated_at = null,
          sessions_valid_after = greatest(sessions_valid_after, clock_timestamp()) where id = member_id;
      audit_changes := '{"status_before":"inactive","status_after":"active"}';
  end case;

  insert into seul.admin_audit_events (actor_member_id, origin, action, resource_type, resource_id, request_id, changes)
    values (actor_id, event_origin, operation, 'admin_member', member_id, correlation_id, audit_changes);
  return true;
end;
$$;

revoke all on function seul.lock_admin_lifecycle(), seul.require_admin_owner(uuid),
  seul.bootstrap_admin_owner(uuid, uuid), seul.register_admin_invitation(uuid, text, text, uuid),
  seul.prepare_admin_invitation(uuid, uuid),
  seul.issue_admin_invitation_proof(uuid, uuid, bytea), seul.guard_invited_auth_identity(),
  seul.finish_admin_invitation_cancellation(uuid),
  seul.reconcile_admin_invitation_cancellations(integer),
  seul.change_admin_member(uuid, uuid, text, uuid, text, uuid, bytea)
  from public, anon, authenticated, service_role;

commit;
