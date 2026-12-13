begin;

alter table seul.media_assets
  add column delete_next_at timestamptz,
  add column delete_attempts integer not null default 0,
  add column delete_token uuid,
  add column delete_lease_until timestamptz,
  add constraint media_assets_delete_work check (
    delete_attempts >= 0
    and (delete_next_at is null or (isfinite(delete_next_at) and lifecycle_state = 'delete_pending'))
    and (num_nonnulls(delete_token, delete_lease_until) = 0
      or (num_nonnulls(delete_token, delete_lease_until) = 2
        and delete_next_at is not null and isfinite(delete_lease_until)
        and reconcile_execution_token is null and publish_execution_token is null)));

alter table seul.media_assets
  drop constraint media_assets_publish_obligation,
  add constraint media_assets_publish_obligation check (
    publish_reconcile_attempts >= 0 and (
      (publish_reconcile_next_at is null and publish_reconcile_attempts = 0
        and lifecycle_state is distinct from 'publish_pending')
      or (publish_reconcile_next_at is not null and isfinite(publish_reconcile_next_at)
        and provider = 'cloudinary' and commercial_public_id is not null
        and lifecycle_state in ('publish_pending', 'delete_pending', 'deleted'))));

create index media_assets_delete_due_idx on seul.media_assets(delete_next_at, id)
where delete_next_at is not null;

-- Automatic mode belongs to the authorized reference-removal transaction.
-- The caller takes the administrative lifecycle lock before locking media or
-- changing references, maintaining the same lock order as publication.
create function seul.request_media_deletion(
  subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint,
  media_id uuid, automatic boolean
) returns text language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
declare
  actor_id uuid;
  entry seul.media_assets;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'media deletion requires READ COMMITTED' using errcode = '25000';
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
  if not found then raise exception 'media deletion denied' using errcode = '42501'; end if;

  select m.* into entry from seul.media_assets m where m.id = media_id for update;
  if not found then raise exception 'media not found' using errcode = 'P0002'; end if;
  perform seul.require_current_admin_session(subject_id, session_id, aal);
  perform seul.require_admin_token_expiry(expires_at);
  if automatic is not true then
    perform seul.require_recent_admin_owner(subject_id, session_id, aal, totp_at);
  end if;
  if entry.provider_account is distinct from 'seul-media-fixture' then
    raise exception 'real media deletion disabled' using errcode = '55000';
  end if;
  if entry.lifecycle_state = 'deleted' then return 'deleted'; end if;
  if exists (select 1 from seul.product_images where media_asset_id = entry.id)
    or exists (select 1 from seul.size_guides where media_asset_id = entry.id) then
    if automatic is true then return 'referenced'; end if;
    raise exception 'media is still referenced' using errcode = '55000';
  end if;
  if entry.reconcile_execution_token is not null or entry.publish_lease_until > clock_timestamp() then
    raise exception 'media processing is active' using errcode = '55000';
  end if;
  if entry.delete_next_at is null then
    update seul.media_assets set lifecycle_state = 'delete_pending',
      delete_requested_at = coalesce(entry.delete_requested_at, clock_timestamp()),
      delete_next_at = clock_timestamp() + interval '5 minutes',
      publish_execution_token = null, publish_lease_until = null
    where id = entry.id;
    insert into seul.admin_audit_events
      (actor_member_id, origin, action, resource_type, resource_id, request_id)
    values (actor_id, 'member', case when automatic is true then 'queue_unreferenced_media_deletion'
      else 'request_media_deletion' end, 'media_asset', entry.id, entry.issuance_key);
  end if;
  perform seul.ensure_media_signing_fixture_job();
  perform seul.require_admin_token_expiry(expires_at);
  return 'delete_pending';
end;
$$;

-- Technical retries can only claim a committed obligation. No actor role is
-- borrowed from the authorizing request and there is no capability to queue work.
create function seul.claim_media_deletion(media_id uuid) returns jsonb
language plpgsql volatile security invoker set search_path = pg_catalog, pg_temp as $$
declare entry seul.media_assets;
begin
  update seul.media_assets m set delete_token = gen_random_uuid(),
    delete_lease_until = clock_timestamp() + interval '90 seconds'
  where m.id = media_id and m.provider_account = 'seul-media-fixture'
    and m.lifecycle_state = 'delete_pending' and m.delete_next_at is not null
    and (m.delete_attempts = 0 or m.delete_next_at <= clock_timestamp())
    and coalesce(m.delete_lease_until <= clock_timestamp(), true)
    and m.reconcile_execution_token is null and m.publish_execution_token is null
  returning m.* into entry;
  if not found then raise exception 'media deletion lease unavailable' using errcode = '55000'; end if;
  return jsonb_build_object('state', 'delete_pending', 'token', entry.delete_token,
    'account', entry.provider_account, 'originalPublicId', entry.original_public_id,
    'originalAssetId', entry.original_asset_id, 'originalVersion', entry.original_version,
    'commercialPublicId', entry.commercial_public_id,
    'commercialAssetId', entry.commercial_asset_id, 'commercialVersion', entry.commercial_version);
end;
$$;

create function seul.edge_prepare_media_deletion(
  subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, media_id uuid
) returns jsonb language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
begin
  if seul.request_media_deletion(subject_id, session_id, aal, totp_at, expires_at, media_id, false) = 'deleted' then
    return jsonb_build_object('state', 'deleted');
  end if;
  return seul.claim_media_deletion(media_id);
end;
$$;

create function seul.edge_finish_media_deletion(
  media_id uuid, execution_token uuid, original_absent boolean, commercial_absent boolean
) returns text language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
declare entry seul.media_assets;
begin
  select m.* into entry from seul.media_assets m where m.id = media_id
    and m.provider_account = 'seul-media-fixture' for update;
  if not found then raise exception 'media not found' using errcode = 'P0002'; end if;
  if entry.lifecycle_state = 'deleted' then return 'deleted'; end if;
  if entry.delete_token is null or entry.delete_token is distinct from execution_token
    or entry.delete_lease_until <= clock_timestamp() then
    raise exception 'media deletion lease unavailable' using errcode = '55000';
  end if;
  if original_absent is true then
    entry.original_absent_at := coalesce(entry.original_absent_at, clock_timestamp());
  end if;
  if commercial_absent is true and entry.commercial_public_id is not null then
    entry.commercial_absent_at := coalesce(entry.commercial_absent_at, clock_timestamp());
  end if;
  -- The final scan must observe both absent together. An older observation
  -- cannot certify absence in the presence of a late upload.
  if original_absent is true and (entry.commercial_public_id is null or commercial_absent is true) then
    update seul.media_assets set lifecycle_state = 'deleted', deleted_at = clock_timestamp(),
      original_absent_at = entry.original_absent_at, commercial_absent_at = entry.commercial_absent_at,
      delete_next_at = null, delete_attempts = 0, delete_token = null, delete_lease_until = null
    where id = media_id;
    insert into seul.admin_audit_events(origin, action, resource_type, resource_id, request_id)
    values ('system', 'complete_media_deletion', 'media_asset', entry.id, entry.issuance_key);
    return 'deleted';
  end if;
  update seul.media_assets set original_absent_at = entry.original_absent_at,
    commercial_absent_at = entry.commercial_absent_at,
    delete_token = null, delete_lease_until = null,
    delete_attempts = least(entry.delete_attempts, 30) + 1,
    delete_next_at = clock_timestamp() + make_interval(mins => least(60, 5 * (1 << least(entry.delete_attempts, 4))))
  where id = media_id;
  return 'delete_pending';
end;
$$;

revoke all on function seul.request_media_deletion(uuid, uuid, text, bigint, bigint, uuid, boolean),
  seul.claim_media_deletion(uuid), seul.edge_prepare_media_deletion(uuid, uuid, text, bigint, bigint, uuid),
  seul.edge_finish_media_deletion(uuid, uuid, boolean, boolean)
from public, anon, authenticated, service_role;
grant execute on function seul.edge_prepare_media_deletion(uuid, uuid, text, bigint, bigint, uuid),
  seul.edge_finish_media_deletion(uuid, uuid, boolean, boolean) to seul_admin_edge;

create or replace function seul.tick_media_signing_fixture() returns void
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
begin
  perform pg_advisory_xact_lock(1937054831, 2);
  if not exists (
    select 1 from seul.media_assets
    where (provider = 'cloudinary' and reconcile_phase <> 'complete')
      or publish_reconcile_next_at is not null
    or delete_next_at is not null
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

  with due as (
    select id from seul.media_assets where provider_account = 'seul-media-fixture'
      and delete_next_at <= clock_timestamp()
      and coalesce(delete_lease_until <= clock_timestamp(), true)
      and reconcile_execution_token is null
    order by delete_next_at, id limit 100 for update skip locked
  )
  update seul.media_assets m set delete_token = null, delete_lease_until = null,
    delete_attempts = least(m.delete_attempts,30) + 1,
    delete_next_at = clock_timestamp() + make_interval(mins => least(60, 5 * (1 << least(m.delete_attempts,4))))
  from due where m.id = due.id;

  if exists (
    select 1 from seul.media_assets where provider_account = 'seul-media-fixture'
      and reconcile_next_at <= clock_timestamp()
  ) then
    raise warning 'synthetic upload reconciliation has no worker';
  end if;
end;
$$;

commit;
