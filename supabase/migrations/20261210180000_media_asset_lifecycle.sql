begin;

alter table seul.media_assets
  alter column bucket drop not null,
  alter column object_path drop not null,
  alter column width drop not null,
  alter column height drop not null,
  add column provider text not null default 'repo-demo',
  add column provider_account text,
  add column lifecycle_state text,
  add column original_public_id text,
  add column original_asset_id text,
  add column original_version bigint,
  add column original_format text,
  add column original_bytes bigint,
  add column original_verified_at timestamptz,
  add column commercial_public_id text,
  add column commercial_asset_id text,
  add column commercial_version bigint,
  add column commercial_format text,
  add column commercial_bytes bigint,
  add column commercial_width integer,
  add column commercial_height integer,
  add column commercial_verified_at timestamptz,
  add column issued_by uuid references seul.admin_members(id) on delete restrict,
  add column issuance_key uuid,
  add column signing_protocol smallint,
  add column signing_key_ref text,
  add column signing_algorithm text,
  add column signing_preset text,
  add column signature_issued_at timestamptz,
  add column signature_expires_at timestamptz,
  add column intent_expires_at timestamptz,
  add column reconcile_phase text,
  add column reconcile_next_at timestamptz,
  add column reconcile_attempts integer,
  add column reconcile_lease_until timestamptz,
  add column reconcile_execution_token uuid,
  add column reconcile_first_completed_at timestamptz,
  add column reconcile_final_completed_at timestamptz,
  add column published_at timestamptz,
  add column delete_requested_at timestamptz,
  add column original_absent_at timestamptz,
  add column commercial_absent_at timestamptz,
  add column deleted_at timestamptz;

comment on column seul.media_assets.signing_protocol is
  'Version 1 signs a fixed parameter set: async=false, backup=false, eager_async=false, overwrite=false, type=authenticated, public_id=original_public_id, timestamp=signature_issued_at in Unix seconds, upload_preset=signing_preset. The provider account and public key reference select the destination and server-side key. Never store the secret or signature.';
comment on column seul.media_assets.reconcile_next_at is
  'Earliest next dispatch, including retries. Initial phases are relative to issuance (+2 hours, +24 hours), independent of the lifecycle.';
comment on column seul.media_assets.original_absent_at is
  'Time of the last confirmed absence for deletion; it does not prove there can be no exceptionally late upload.';

alter table seul.media_assets
  add constraint media_assets_provider_shape check (
    (provider = 'repo-demo' and num_nonnulls(bucket, object_path, width, height) = 4
      and num_nonnulls(provider_account, lifecycle_state, original_public_id, original_asset_id,
        original_version, original_format, original_bytes, original_verified_at,
        commercial_public_id, commercial_asset_id, commercial_version, commercial_format,
        commercial_bytes, commercial_width, commercial_height, commercial_verified_at,
        issued_by, issuance_key, signing_protocol, signing_key_ref, signing_algorithm,
        signing_preset, signature_issued_at, signature_expires_at, intent_expires_at,
        reconcile_phase, reconcile_next_at, reconcile_attempts, reconcile_lease_until,
        reconcile_execution_token, reconcile_first_completed_at, reconcile_final_completed_at,
        published_at, delete_requested_at, original_absent_at, commercial_absent_at, deleted_at) = 0)
    or
    (provider = 'cloudinary' and bucket is null and object_path is null
      and num_nonnulls(provider_account, lifecycle_state, original_public_id, issued_by, issuance_key,
        signing_protocol, signing_key_ref, signing_algorithm, signing_preset, signature_issued_at,
        signature_expires_at, intent_expires_at, reconcile_phase, reconcile_attempts) = 14
      and provider_account ~ '^[a-z][a-z0-9-]{1,127}$'
      and original_public_id ~ '^seul/original/[a-f0-9]{32}$'
      and (commercial_public_id is null or commercial_public_id ~ '^seul/commercial/[a-f0-9]{32}$')
      and (original_asset_id is null or original_asset_id ~ '^[a-f0-9]{32}$')
      and (commercial_asset_id is null or commercial_asset_id ~ '^[a-f0-9]{32}$')
      and (original_asset_id is null or commercial_asset_id is null or original_asset_id <> commercial_asset_id)
      and signing_protocol = 1
      and signing_key_ref ~ '^[A-Za-z0-9_-]{1,128}$'
      and signing_algorithm in ('sha1', 'sha256')
      and signing_preset ~ '^[A-Za-z0-9_-]{1,128}$')
  ),
  add constraint media_assets_signature_window check (
    provider <> 'cloudinary' or (
      isfinite(signature_issued_at)
      and signature_issued_at = date_trunc('second', signature_issued_at)
      and signature_expires_at = signature_issued_at + interval '1 hour'
      and intent_expires_at > signature_issued_at and intent_expires_at <= signature_expires_at
    )
  ),
  add constraint media_assets_original_metadata check (
    provider <> 'cloudinary' or
    num_nonnulls(original_asset_id, original_version, original_format,
      original_bytes, width, height, mime_type, original_verified_at) = 0 or (
      num_nonnulls(original_asset_id, original_version, original_format,
        original_bytes, width, height, mime_type, original_verified_at) = 8
      and original_version > 0
      and original_format in ('jpg', 'png', 'webp')
      and mime_type = case when original_format = 'jpg' then 'image/jpeg' else 'image/' || original_format end
      and original_bytes between 1 and 10000000
      and width > 0 and height > 0 and width::bigint * height <= 25000000
      and isfinite(original_verified_at)
      and original_verified_at >= signature_issued_at and original_verified_at <= intent_expires_at
    )
  ),
  add constraint media_assets_commercial_metadata check (
    provider <> 'cloudinary' or
    num_nonnulls(commercial_asset_id, commercial_version, commercial_format,
      commercial_bytes, commercial_width, commercial_height, commercial_verified_at) = 0 or (
      num_nonnulls(commercial_public_id, commercial_asset_id, commercial_version, commercial_format,
        commercial_bytes, commercial_width, commercial_height, commercial_verified_at) = 8
      and commercial_version > 0 and original_verified_at is not null
      and commercial_format in ('jpg', 'png', 'webp')
      and commercial_bytes between 1 and 10000000
      and commercial_width between 1 and 1600 and commercial_height between 1 and 1600
      and isfinite(commercial_verified_at) and commercial_verified_at >= original_verified_at
    )
  ),
  add constraint media_assets_lifecycle_shape check (
    provider <> 'cloudinary' or (
      lifecycle_state in ('awaiting_upload', 'verified', 'publish_pending', 'published',
        'rejected', 'delete_pending', 'deleted')
      and (lifecycle_state <> 'awaiting_upload' or original_verified_at is null)
      and (lifecycle_state not in ('verified', 'publish_pending', 'published') or original_verified_at is not null)
      and (lifecycle_state not in ('publish_pending', 'published') or commercial_public_id is not null)
      and (commercial_public_id is null or original_verified_at is not null)
      and (lifecycle_state <> 'published' or published_at is not null)
      and (published_at is null or (
        lifecycle_state in ('published', 'delete_pending', 'deleted') and commercial_verified_at is not null
        and isfinite(published_at) and published_at >= commercial_verified_at))
      and (lifecycle_state in ('delete_pending', 'deleted')) = (delete_requested_at is not null)
      and (delete_requested_at is null or (isfinite(delete_requested_at)
        and delete_requested_at >= coalesce(published_at, original_verified_at, signature_issued_at)))
      and (original_absent_at is null or (delete_requested_at is not null
        and isfinite(original_absent_at) and original_absent_at >= delete_requested_at))
      and (commercial_absent_at is null or (commercial_public_id is not null and delete_requested_at is not null
        and isfinite(commercial_absent_at) and commercial_absent_at >= delete_requested_at))
      and (lifecycle_state = 'deleted') = (deleted_at is not null)
      and (deleted_at is null or (isfinite(deleted_at)
        and original_absent_at is not null and deleted_at >= original_absent_at
        and (commercial_public_id is null or (commercial_absent_at is not null and deleted_at >= commercial_absent_at))))
    )
  ),
  add constraint media_assets_reconcile_shape check (
    provider <> 'cloudinary' or (
      reconcile_attempts >= 0
      and (reconcile_execution_token is null) = (reconcile_lease_until is null)
      and (reconcile_lease_until is null or (
        reconcile_next_at is not null and isfinite(reconcile_lease_until) and reconcile_lease_until > reconcile_next_at))
      and (reconcile_first_completed_at is null or (isfinite(reconcile_first_completed_at)
        and reconcile_first_completed_at >= signature_issued_at + interval '2 hours'))
      and (reconcile_final_completed_at is null or (isfinite(reconcile_final_completed_at)
        and reconcile_first_completed_at is not null and reconcile_final_completed_at >= reconcile_first_completed_at
        and reconcile_final_completed_at >= signature_issued_at + interval '24 hours'))
      and (
        (reconcile_phase = 'first' and reconcile_first_completed_at is null and reconcile_final_completed_at is null
          and reconcile_next_at is not null and isfinite(reconcile_next_at)
          and reconcile_next_at >= signature_issued_at + interval '2 hours')
        or
        (reconcile_phase = 'final' and reconcile_first_completed_at is not null and reconcile_final_completed_at is null
          and reconcile_next_at is not null and isfinite(reconcile_next_at)
          and reconcile_next_at >= greatest(reconcile_first_completed_at, signature_issued_at + interval '24 hours'))
        or
        (reconcile_phase = 'complete' and reconcile_final_completed_at is not null and reconcile_next_at is null
          and reconcile_execution_token is null)
      )
    )
  );

create unique index media_assets_original_public_uidx
  on seul.media_assets(provider_account, original_public_id) where original_public_id is not null;
create unique index media_assets_commercial_public_uidx
  on seul.media_assets(provider_account, commercial_public_id) where commercial_public_id is not null;
create unique index media_assets_original_asset_uidx
  on seul.media_assets(original_asset_id) where original_asset_id is not null;
create unique index media_assets_commercial_asset_uidx
  on seul.media_assets(commercial_asset_id) where commercial_asset_id is not null;
create unique index media_assets_issuance_uidx
  on seul.media_assets(issued_by, issuance_key) where issued_by is not null;
create index media_assets_actor_issuance_idx
  on seul.media_assets(issued_by, signature_issued_at desc) where issued_by is not null;
create index media_assets_reconcile_ready_idx
  on seul.media_assets(reconcile_next_at, id) where reconcile_next_at is not null and reconcile_execution_token is null;
create index media_assets_reconcile_expired_lease_idx
  on seul.media_assets(reconcile_lease_until, id) where reconcile_execution_token is not null;

-- Identity writes share a lock because an Asset ID is unique across both slots.
-- At READ COMMITTED the volatile trigger sees the winner's committed row after
-- waiting. Reject stronger snapshot isolation explicitly for these writes.
create function seul.guard_media_asset_identity() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    if old.provider = 'cloudinary' then
      raise exception 'Cloudinary identity must be retained' using errcode = '23514';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.provider <> new.provider then
      raise exception 'Media provider cannot be changed' using errcode = '23514';
    end if;
    if old.provider = 'cloudinary' and (
      row(old.provider_account, old.original_public_id, old.issued_by, old.issuance_key,
        old.signing_protocol, old.signing_key_ref, old.signing_algorithm, old.signing_preset,
        old.signature_issued_at, old.signature_expires_at, old.intent_expires_at)
      is distinct from
      row(new.provider_account, new.original_public_id, new.issued_by, new.issuance_key,
        new.signing_protocol, new.signing_key_ref, new.signing_algorithm, new.signing_preset,
        new.signature_issued_at, new.signature_expires_at, new.intent_expires_at)
      or (old.commercial_public_id is not null
        and old.commercial_public_id is distinct from new.commercial_public_id)
      or (old.original_verified_at is not null
        and row(old.original_asset_id, old.original_version, old.original_format,
          old.original_bytes, old.width, old.height, old.mime_type, old.original_verified_at)
        is distinct from row(new.original_asset_id, new.original_version, new.original_format,
          new.original_bytes, new.width, new.height, new.mime_type, new.original_verified_at))
      or (old.commercial_verified_at is not null
        and row(old.commercial_asset_id, old.commercial_version, old.commercial_format,
          old.commercial_bytes, old.commercial_width, old.commercial_height, old.commercial_verified_at)
        is distinct from row(new.commercial_asset_id, new.commercial_version, new.commercial_format,
          new.commercial_bytes, new.commercial_width, new.commercial_height, new.commercial_verified_at))
      or (old.lifecycle_state = 'deleted' and new.lifecycle_state <> 'deleted')
      or (old.published_at is not null and old.published_at is distinct from new.published_at)
      or (old.deleted_at is not null and old.deleted_at is distinct from new.deleted_at)
      or (old.reconcile_first_completed_at is not null
        and old.reconcile_first_completed_at is distinct from new.reconcile_first_completed_at)
      or (old.reconcile_final_completed_at is not null
        and old.reconcile_final_completed_at is distinct from new.reconcile_final_completed_at)
    ) then
      raise exception 'Media history cannot be replaced' using errcode = '23514';
    end if;

    if old.provider = 'cloudinary'
      and old.lifecycle_state in ('verified', 'publish_pending', 'published')
      and new.lifecycle_state not in ('verified', 'publish_pending', 'published') then
      if current_setting('transaction_isolation') <> 'read committed' then
        raise exception 'Media reference changes require READ COMMITTED' using errcode = '25000';
      end if;
      if exists (select 1 from seul.product_images where media_asset_id = old.id)
        or exists (select 1 from seul.size_guides where media_asset_id = old.id) then
        raise exception 'Referenced media cannot leave the attachable states' using errcode = '23503';
      end if;
    end if;

    if row(old.original_asset_id, old.commercial_asset_id)
      is not distinct from row(new.original_asset_id, new.commercial_asset_id) then
      return new;
    end if;
  end if;

  if new.provider = 'cloudinary'
    and (new.original_asset_id is not null or new.commercial_asset_id is not null) then
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'Media identity changes require READ COMMITTED' using errcode = '25000';
    end if;
    perform pg_advisory_xact_lock(1937054831, 1);
    if exists (select 1 from seul.media_assets
        where id <> new.id and commercial_asset_id = new.original_asset_id)
      or exists (select 1 from seul.media_assets
        where id <> new.id and original_asset_id = new.commercial_asset_id) then
      raise exception 'Asset ID is already registered under another media identity' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

-- The FK alone cannot prevent physical removal at the provider. A new
-- association locks the same media row that a lifecycle update must lock.
create function seul.guard_media_asset_attachment() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  asset_provider text;
  asset_state text;
begin
  if tg_op = 'UPDATE' and old.media_asset_id = new.media_asset_id then
    return new;
  end if;
  select provider, lifecycle_state into asset_provider, asset_state
  from seul.media_assets where id = new.media_asset_id for update;
  if asset_provider = 'cloudinary' then
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'Media reference changes require READ COMMITTED' using errcode = '25000';
    end if;
    if asset_state not in ('verified', 'publish_pending', 'published') then
      raise exception 'Media is not attachable' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function seul.guard_media_asset_identity() from public, anon, authenticated, service_role;
revoke all on function seul.guard_media_asset_attachment() from public, anon, authenticated, service_role;

create trigger guard_media_asset_identity
before insert or update or delete on seul.media_assets
for each row execute function seul.guard_media_asset_identity();

create trigger guard_product_image_media_asset
before insert or update of media_asset_id on seul.product_images
for each row execute function seul.guard_media_asset_attachment();

create trigger guard_size_guide_media_asset
before insert or update of media_asset_id on seul.size_guides
for each row execute function seul.guard_media_asset_attachment();

-- Column-level catalog ACLs are intentional. Keep the six repo-demo references
-- working and prevent this role from reading any Cloudinary row in this phase.
alter policy catalog_reader_select on seul.media_assets using (provider = 'repo-demo');

commit;
