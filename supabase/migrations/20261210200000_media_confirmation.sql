begin;

-- Invoked only from the two fixed Edge capabilities. Locks last for one SQL
-- call, never across the provider lookup.
create function seul.lock_media_confirmation(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, intent_id uuid
) returns seul.media_assets
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
declare
  actor_id uuid;
  entry seul.media_assets;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'media confirmation requires READ COMMITTED' using errcode = '25000';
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
    raise exception 'media confirmation authorization denied' using errcode = '42501';
  end if;

  select m.* into entry from seul.media_assets m
    where m.id = intent_id and m.provider = 'cloudinary' and m.issued_by = actor_id for update;
  if not found then
    raise exception 'media intent not found' using errcode = 'P0002';
  end if;
  perform seul.require_current_admin_session(subject_id, session_id, aal);
  perform seul.require_admin_token_expiry(expires_at);
  if entry.intent_expires_at <= clock_timestamp() then
    raise exception 'media intent expired' using errcode = 'P0410';
  end if;
  if entry.lifecycle_state not in ('awaiting_upload', 'verified', 'rejected')
    or entry.reconcile_execution_token is not null then
    raise exception 'media intent unavailable for confirmation' using errcode = '55000';
  end if;
  return entry;
end;
$$;

create function seul.edge_prepare_media_confirmation(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, intent_id uuid
) returns jsonb
language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare entry seul.media_assets;
begin
  entry := seul.lock_media_confirmation(subject_id, session_id, aal, expires_at, intent_id);
  if entry.lifecycle_state = 'rejected' then
    return jsonb_build_object('state', 'rejected');
  end if;
  return jsonb_build_object('state', 'lookup', 'account', entry.provider_account, 'publicId', entry.original_public_id);
end;
$$;

create function seul.edge_finish_media_confirmation(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, intent_id uuid,
  reported_account text, reported_public_id text, reported_asset_id text,
  reported_version bigint, reported_resource_type text, reported_delivery_type text,
  reported_format text, reported_bytes bigint, reported_width bigint, reported_height bigint
) returns text
language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare
  entry seul.media_assets;
  verified_at timestamptz;
  action_name text;
  result_state text;
begin
  entry := seul.lock_media_confirmation(subject_id, session_id, aal, expires_at, intent_id);
  if reported_account is distinct from entry.provider_account
    or reported_public_id is distinct from entry.original_public_id
    or reported_resource_type is distinct from 'image'
    or reported_delivery_type is distinct from 'authenticated'
    or not coalesce(reported_asset_id ~ '^[a-f0-9]{32}$', false)
    or reported_version is null or reported_version <= 0
    or not coalesce(reported_format ~ '^[a-z0-9]{1,16}$', false)
    or num_nonnulls(reported_bytes, reported_width, reported_height) <> 3 then
    raise exception 'provider evidence is inconsistent' using errcode = 'P0502';
  end if;
  verified_at := clock_timestamp();
  if verified_at >= entry.intent_expires_at then
    raise exception 'media intent expired' using errcode = 'P0410';
  end if;
  if entry.lifecycle_state = 'rejected' then
    return 'rejected';
  end if;
  if entry.lifecycle_state = 'verified' then
    if row(entry.original_asset_id, entry.original_version, entry.original_format,
        entry.original_bytes, entry.width::bigint, entry.height::bigint) is distinct from
      row(reported_asset_id, reported_version, reported_format,
        reported_bytes, reported_width, reported_height) then
      raise exception 'verified original conflicts with provider evidence' using errcode = '55000';
    end if;
    return 'verified';
  end if;

  if reported_format not in ('jpg', 'png', 'webp')
    or reported_bytes not between 1 and 10000000
    or reported_width <= 0 or reported_height <= 0
    or reported_width::numeric * reported_height > 25000000 then
    update seul.media_assets set lifecycle_state = 'rejected' where id = entry.id;
    result_state := 'rejected';
    action_name := 'reject_media_upload';
  else
    update seul.media_assets set lifecycle_state = 'verified',
      original_asset_id = reported_asset_id, original_version = reported_version,
      original_format = reported_format, original_bytes = reported_bytes,
      width = reported_width::integer, height = reported_height::integer,
      mime_type = case reported_format when 'jpg' then 'image/jpeg' else 'image/' || reported_format end,
      original_verified_at = verified_at
    where id = entry.id;
    result_state := 'verified';
    action_name := 'confirm_media_upload';
  end if;

  insert into seul.admin_audit_events
    (actor_member_id, origin, action, resource_type, resource_id, request_id)
  values (entry.issued_by, 'member', action_name, 'media_asset', entry.id, entry.issuance_key);
  perform seul.require_admin_token_expiry(expires_at);
  if clock_timestamp() >= entry.intent_expires_at then
    raise exception 'media intent expired' using errcode = 'P0410';
  end if;
  return result_state;
end;
$$;

revoke all on function
  seul.lock_media_confirmation(uuid, uuid, text, bigint, uuid),
  seul.edge_prepare_media_confirmation(uuid, uuid, text, bigint, uuid),
  seul.edge_finish_media_confirmation(uuid, uuid, text, bigint, uuid,
    text, text, text, bigint, text, text, text, bigint, bigint, bigint)
from public, anon, authenticated, service_role;

grant execute on function
  seul.edge_prepare_media_confirmation(uuid, uuid, text, bigint, uuid),
  seul.edge_finish_media_confirmation(uuid, uuid, text, bigint, uuid,
    text, text, text, bigint, text, text, text, bigint, bigint, bigint)
to seul_admin_edge;

commit;
