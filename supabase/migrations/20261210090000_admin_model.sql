begin;

create table seul.admin_members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete restrict,
  invitation_email text collate "C",
  invited_by_member_id uuid references seul.admin_members(id) on delete restrict,
  invited_at timestamptz,
  role text not null check (role in ('owner', 'admin', 'operator')),
  status text not null default 'invited' check (status in ('invited', 'active', 'inactive', 'cancelled')),
  activated_at timestamptz,
  deactivated_at timestamptz,
  cancelled_at timestamptz,
  mfa_status text not null default 'ready' check (mfa_status in ('ready', 'recovery_required')),
  sessions_valid_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_members_invitation_fields check (
    (invitation_email is null) = (invited_at is null)
    and (invited_by_member_id is null or (invited_at is not null and invited_by_member_id <> id))
    and (invitation_email is null or (char_length(invitation_email) <= 254
      and invitation_email = lower(btrim(invitation_email) collate "default")
      and invitation_email ~ '^[^[:space:]@]+@[^[:space:]@]+$'))
  ),
  constraint admin_members_lifecycle check (
    case status
      when 'invited' then invited_at is not null and activated_at is null
        and deactivated_at is null and cancelled_at is null
      when 'active' then auth_user_id is not null and activated_at is not null
        and deactivated_at is null and cancelled_at is null
      when 'inactive' then auth_user_id is not null and activated_at is not null
        and deactivated_at is not null and cancelled_at is null
      when 'cancelled' then invited_at is not null and cancelled_at is not null
        and activated_at is null and deactivated_at is null
      else false
    end
    and (invited_at is null or activated_at is null or activated_at >= invited_at)
    and (deactivated_at is null or deactivated_at >= activated_at)
    and (cancelled_at is null or cancelled_at >= invited_at)
  ),
  constraint admin_members_mfa_recovery check (
    mfa_status = 'ready' or (
      auth_user_id is not null and status in ('active', 'inactive') and sessions_valid_after is not null
    )
  )
);

-- Historic emails are not a source of authorization or a global identity key.
create unique index admin_members_pending_email_idx
  on seul.admin_members (invitation_email) where status = 'invited';
create index admin_members_inviter_idx on seul.admin_members (invited_by_member_id);
create index admin_members_active_owners_idx on seul.admin_members (id)
  where role = 'owner' and status = 'active';

create trigger touch_updated_at before update on seul.admin_members
for each row execute function seul.set_updated_at();

create function seul.keep_admin_auth_identity() returns trigger
language plpgsql security invoker
set search_path = pg_catalog
as $$
begin
  if old.auth_user_id is not null and new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'linked administrative identity cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger keep_admin_auth_identity before update of auth_user_id on seul.admin_members
for each row execute function seul.keep_admin_auth_identity();

create table seul.admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_member_id uuid references seul.admin_members(id) on delete restrict,
  origin text not null check (origin in ('member', 'bootstrap', 'emergency', 'system')),
  action text not null check (action ~ '^[a-z][a-z0-9_]{0,79}$'),
  resource_type text not null check (resource_type ~ '^[a-z][a-z0-9_]{0,63}$'),
  resource_id uuid not null,
  request_id uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  changes jsonb not null default '{}'::jsonb,
  constraint admin_audit_events_origin_actor check ((origin = 'member') = (actor_member_id is not null)),
  -- Extend the allowlist explicitly when later phases introduce other audited changes.
  constraint admin_audit_events_changes check (
    jsonb_typeof(changes) = 'object'
    and changes - array['role_before', 'role_after', 'status_before', 'status_after', 'mfa_status_before', 'mfa_status_after'] = '{}'::jsonb
    and (not (changes ? 'role_before') or changes -> 'role_before' in ('"owner"'::jsonb, '"admin"'::jsonb, '"operator"'::jsonb))
    and (not (changes ? 'role_after') or changes -> 'role_after' in ('"owner"'::jsonb, '"admin"'::jsonb, '"operator"'::jsonb))
    and (not (changes ? 'status_before') or changes -> 'status_before' in ('"invited"'::jsonb, '"active"'::jsonb, '"inactive"'::jsonb, '"cancelled"'::jsonb))
    and (not (changes ? 'status_after') or changes -> 'status_after' in ('"invited"'::jsonb, '"active"'::jsonb, '"inactive"'::jsonb, '"cancelled"'::jsonb))
    and (not (changes ? 'mfa_status_before') or changes -> 'mfa_status_before' in ('"ready"'::jsonb, '"recovery_required"'::jsonb))
    and (not (changes ? 'mfa_status_after') or changes -> 'mfa_status_after' in ('"ready"'::jsonb, '"recovery_required"'::jsonb))
  )
);

create index admin_audit_events_actor_date_idx
  on seul.admin_audit_events (actor_member_id, occurred_at desc, id desc);
create index admin_audit_events_resource_date_idx
  on seul.admin_audit_events (resource_type, resource_id, occurred_at desc, id desc);
create index admin_audit_events_request_idx on seul.admin_audit_events (request_id);

create function seul.reject_admin_audit_mutation() returns trigger
language plpgsql security invoker
set search_path = pg_catalog
as $$
begin
  raise exception 'admin_audit_events is append-only' using errcode = '55000';
end;
$$;

create trigger admin_audit_events_append_only
before update or delete or truncate on seul.admin_audit_events
for each statement execute function seul.reject_admin_audit_mutation();

alter table seul.admin_members enable row level security;
alter table seul.admin_audit_events enable row level security;
revoke all on table seul.admin_members, seul.admin_audit_events from public, anon, authenticated, service_role;
revoke all on function seul.keep_admin_auth_identity() from public, anon, authenticated, service_role;
revoke all on function seul.reject_admin_audit_mutation() from public, anon, authenticated, service_role;

commit;
