begin;

alter table seul.media_assets
  add column publish_execution_token uuid,
  add column publish_lease_until timestamptz,
  add column publish_reconcile_next_at timestamptz,
  add column publish_reconcile_attempts integer not null default 0,
  add constraint media_assets_publish_obligation check (
    publish_reconcile_attempts >= 0 and (
      (publish_reconcile_next_at is null and publish_reconcile_attempts = 0
        and lifecycle_state is distinct from 'publish_pending')
      or (publish_reconcile_next_at is not null and isfinite(publish_reconcile_next_at)
        and provider = 'cloudinary' and commercial_public_id is not null
        and lifecycle_state in ('publish_pending', 'delete_pending')))),
  add constraint media_assets_publish_lease check (
    num_nonnulls(publish_execution_token, publish_lease_until) = 0
    or (num_nonnulls(publish_execution_token, publish_lease_until) = 2
      and provider = 'cloudinary' and lifecycle_state = 'publish_pending'
      and reconcile_execution_token is null
      and isfinite(publish_lease_until)));

create index media_assets_publish_reconcile_due_idx
  on seul.media_assets(publish_reconcile_next_at, id)
  where publish_reconcile_next_at is not null;

-- Keep the existing job and its serialization key. C.5 will attach provider
-- reconciliation to this dispatch point. This synthetic tick cannot publish.
create or replace function seul.tick_media_signing_fixture() returns void
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
begin
  perform pg_advisory_xact_lock(1937054831, 2);
  if not exists (
    select 1 from seul.media_assets
    where (provider = 'cloudinary' and reconcile_phase <> 'complete')
      or publish_reconcile_next_at is not null
  ) then
    if exists (select 1 from cron.job where jobname = 'seul-media-signing-fixture') then
      perform cron.unschedule('seul-media-signing-fixture');
    end if;
    return;
  end if;

  with due as (
    select id from seul.media_assets
    where provider_account = 'seul-media-fixture'
      and publish_reconcile_next_at <= clock_timestamp()
      and coalesce(publish_lease_until <= clock_timestamp(), true)
      and reconcile_execution_token is null
    order by publish_reconcile_next_at, id
    limit 100 for update skip locked
  )
  update seul.media_assets m set
    publish_execution_token = null, publish_lease_until = null,
    publish_reconcile_attempts = least(m.publish_reconcile_attempts, 30) + 1,
    publish_reconcile_next_at = clock_timestamp() +
      make_interval(mins => least(60, 5 * (1 << least(m.publish_reconcile_attempts, 4))))
  from due where m.id = due.id;

  if exists (
    select 1 from seul.media_assets where provider_account = 'seul-media-fixture'
      and reconcile_next_at <= clock_timestamp()
  ) then
    raise warning 'synthetic upload reconciliation has no worker';
  end if;
end;
$$;

create function seul.lock_media_publication(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, intent_id uuid
) returns seul.media_assets
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
declare
  actor_id uuid;
  entry seul.media_assets;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'media publication requires READ COMMITTED' using errcode = '25000';
  end if;
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  actor_id := seul.require_current_admin_session(subject_id, session_id, aal);
  perform 1 from auth.sessions s
    join auth.users u on u.id = s.user_id
    join auth.mfa_factors f on f.id = s.factor_id
    join seul.admin_members m on m.auth_user_id = u.id
    where s.id = session_id and u.id = subject_id and m.id = actor_id
      and m.role in ('owner', 'admin')
    for share of s, u, f, m;
  if not found then
    raise exception 'media publication authorization denied' using errcode = '42501';
  end if;
  select m.* into entry from seul.media_assets m
    where m.id = intent_id and m.provider = 'cloudinary' for update;
  if not found then
    raise exception 'media intent not found' using errcode = 'P0002';
  end if;
  perform seul.require_current_admin_session(subject_id, session_id, aal);
  perform seul.require_admin_token_expiry(expires_at);
  if entry.lifecycle_state not in ('verified', 'publish_pending', 'published')
    or (entry.lifecycle_state <> 'published' and entry.reconcile_execution_token is not null) then
    raise exception 'media unavailable for publication' using errcode = '55000';
  end if;
  return entry;
end;
$$;

-- These fixed capabilities need row locks on Auth and private media state.
create function seul.edge_prepare_media_publication(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, intent_id uuid
) returns jsonb
language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare entry seul.media_assets;
begin
  entry := seul.lock_media_publication(subject_id, session_id, aal, expires_at, intent_id);
  if entry.lifecycle_state = 'published' then
    return jsonb_build_object('state', 'published');
  end if;
  -- Real publication remains gated until recovery for post-window writes is approved and implemented.
  if entry.provider_account <> 'seul-media-fixture' then
    raise exception 'media publication unavailable' using errcode = '55000';
  end if;
  if entry.publish_lease_until > clock_timestamp() then
    raise exception 'media publication already in progress' using errcode = '55000';
  end if;
  if entry.lifecycle_state = 'verified' then
    insert into seul.admin_audit_events
      (actor_member_id, origin, action, resource_type, resource_id, request_id)
    values (seul.require_current_admin_session(subject_id, session_id, aal),
      'member', 'reserve_media_publication', 'media_asset', entry.id, entry.issuance_key);
  end if;
  update seul.media_assets set lifecycle_state = 'publish_pending',
    commercial_public_id = coalesce(entry.commercial_public_id, 'seul/commercial/' || replace(entry.id::text, '-', '')),
    publish_execution_token = gen_random_uuid(),
    publish_lease_until = clock_timestamp() + interval '90 seconds',
    publish_reconcile_next_at = coalesce(entry.publish_reconcile_next_at, clock_timestamp() + interval '5 minutes')
  where id = entry.id returning * into entry;
  perform seul.ensure_media_signing_fixture_job();
  perform seul.require_admin_token_expiry(expires_at);
  return jsonb_build_object('state', 'reserved', 'token', entry.publish_execution_token,
    'account', entry.provider_account, 'publicId', entry.commercial_public_id,
    'originalPublicId', entry.original_public_id, 'originalAssetId', entry.original_asset_id,
    'originalVersion', entry.original_version, 'originalFormat', entry.original_format,
    'width', entry.width, 'height', entry.height);
end;
$$;

create function seul.edge_finish_media_publication(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, intent_id uuid,
  execution_token uuid, account text, public_id text, asset_id text,
  version bigint, resource_type text, delivery_type text, format text,
  bytes bigint, width integer, height integer, source_marker text
) returns text
language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare
  entry seul.media_assets;
  verified_at timestamptz;
begin
  entry := seul.lock_media_publication(subject_id, session_id, aal, expires_at, intent_id);
  if entry.lifecycle_state <> 'publish_pending' or execution_token is null
    or execution_token is distinct from entry.publish_execution_token
    or entry.publish_lease_until <= clock_timestamp() then
    raise exception 'media publication claim unavailable' using errcode = '55000';
  end if;
  if account is distinct from entry.provider_account or public_id is distinct from entry.commercial_public_id
    or resource_type is distinct from 'image' or delivery_type is distinct from 'upload'
    or source_marker is distinct from entry.original_asset_id || '_' || entry.original_version::text
    or asset_id is not distinct from entry.original_asset_id
    or not coalesce(asset_id ~ '^[a-f0-9]{32}$', false)
    or not coalesce(version > 0 and format in ('jpg', 'png', 'webp')
      and bytes between 1 and 10000000
      and width between 1 and least(1600, entry.width)
      and height between 1 and least(1600, entry.height), false) then
    raise exception 'commercial evidence is inconsistent' using errcode = 'P0502';
  end if;
  verified_at := clock_timestamp();
  update seul.media_assets set lifecycle_state = 'published',
    commercial_asset_id = asset_id, commercial_version = version, commercial_format = format,
    commercial_bytes = bytes, commercial_width = edge_finish_media_publication.width,
    commercial_height = edge_finish_media_publication.height,
    commercial_verified_at = verified_at, published_at = verified_at,
    publish_execution_token = null, publish_lease_until = null,
    publish_reconcile_next_at = null, publish_reconcile_attempts = 0
  where id = entry.id;
  insert into seul.admin_audit_events
    (actor_member_id, origin, action, resource_type, resource_id, request_id)
  values (seul.require_current_admin_session(subject_id, session_id, aal),
    'member', 'publish_media', 'media_asset', entry.id, entry.issuance_key);
  perform seul.require_admin_token_expiry(expires_at);
  return 'published';
end;
$$;

revoke all on function
  seul.lock_media_publication(uuid, uuid, text, bigint, uuid),
  seul.edge_prepare_media_publication(uuid, uuid, text, bigint, uuid),
  seul.edge_finish_media_publication(uuid, uuid, text, bigint, uuid, uuid,
    text, text, text, bigint, text, text, text, bigint, integer, integer, text)
from public, anon, authenticated, service_role;
grant execute on function
  seul.edge_prepare_media_publication(uuid, uuid, text, bigint, uuid),
  seul.edge_finish_media_publication(uuid, uuid, text, bigint, uuid, uuid,
    text, text, text, bigint, text, text, text, bigint, integer, integer, text)
to seul_admin_edge;
commit;
