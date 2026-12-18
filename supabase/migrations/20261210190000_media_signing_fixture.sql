begin;

-- This callback is only for synthetic issuance in C.1. It never confirms a
-- reconciliation. C.5 must install the real worker before enabling real signing.
create function seul.tick_media_signing_fixture() returns void
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
begin
  perform pg_advisory_xact_lock(1937054831, 2);
  if not exists (
    select 1 from seul.media_assets where provider_account = 'seul-media-fixture'
      and reconcile_phase <> 'complete'
  ) then
    perform cron.unschedule('seul-media-signing-fixture');
  elsif exists (
    select 1 from seul.media_assets where provider_account = 'seul-media-fixture'
      and reconcile_next_at <= clock_timestamp()
  ) then
    raise exception 'synthetic reconciliation has no worker' using errcode = '55000';
  end if;
end;
$$;

create function seul.ensure_media_signing_fixture_job() returns void
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp as $$
declare
  job_command constant text := 'select seul.tick_media_signing_fixture()';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
    or current_setting('cron.database_name', true) is distinct from current_database()
    or coalesce(current_setting('cron.launch_active_jobs', true), 'on') <> 'on'
    or not exists (select 1 from pg_stat_activity where backend_type = 'pg_cron launcher') then
    raise exception 'synthetic scheduler unavailable' using errcode = '55006';
  end if;
  perform pg_advisory_xact_lock(1937054831, 2);
  if exists (
    select 1 from cron.job where jobname = 'seul-media-signing-fixture'
      and (username <> current_user or database <> current_database()
        or command <> job_command or schedule <> '* * * * *' or not active)
  ) then
    raise exception 'synthetic scheduler configuration conflict' using errcode = '55006';
  end if;
  if not exists (select 1 from cron.job where jobname = 'seul-media-signing-fixture') then
    perform cron.schedule('seul-media-signing-fixture', '* * * * *', job_command);
  end if;
end;
$$;

create function seul.edge_issue_media_fixture(
  subject_id uuid, session_id uuid, aal text, expires_at bigint, request_id uuid, revision text
) returns jsonb
language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare
  actor_id uuid;
  entry seul.media_assets;
  issued_at timestamptz;
  observed_at timestamptz;
begin
  if current_setting('transaction_isolation') <> 'read committed'
    or request_id is null or revision is null or revision not in ('v1', 'v2') then
    raise exception 'invalid synthetic signing arguments' using errcode = '22023';
  end if;

  -- Use the same lock as role, membership and recovery mutations.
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
    raise exception 'media signing authorization denied' using errcode = '42501';
  end if;
  perform seul.require_current_admin_session(subject_id, session_id, aal);
  perform seul.require_admin_token_expiry(expires_at);
  perform seul.ensure_media_signing_fixture_job();

  select m.* into entry from seul.media_assets m
    where m.issued_by = actor_id and m.issuance_key = request_id for update;
  observed_at := clock_timestamp();
  perform seul.require_current_admin_session(subject_id, session_id, aal);
  perform seul.require_admin_token_expiry(expires_at);
  if entry.id is not null then
    if entry.provider_account is distinct from 'seul-media-fixture'
      or entry.lifecycle_state <> 'awaiting_upload' or entry.intent_expires_at <= observed_at then
      raise exception 'media intent cannot be replayed' using errcode = '55000';
    end if;
  else
    if (
      select count(*) from seul.media_assets m
      where m.issued_by = actor_id
        and m.signature_issued_at >= date_trunc('second', observed_at - interval '10 minutes')
        and m.created_at > observed_at - interval '10 minutes'
    ) >= 30 then
      raise exception 'media authorization quota exceeded' using errcode = 'P0429';
    end if;

    issued_at := date_trunc('second', observed_at);
    insert into seul.media_assets (
      provider, provider_account, lifecycle_state, original_public_id, issued_by, issuance_key,
      signing_protocol, signing_key_ref, signing_algorithm, signing_preset, signature_issued_at,
      signature_expires_at, intent_expires_at, reconcile_phase, reconcile_next_at,
      reconcile_attempts, created_at
    ) values (
      'cloudinary', 'seul-media-fixture', 'awaiting_upload',
      'seul/original/' || replace(gen_random_uuid()::text, '-', ''), actor_id, request_id,
      1, 'fixture-' || revision, 'sha256', 'fixture-preset-' || revision, issued_at,
      issued_at + interval '1 hour', issued_at + interval '15 minutes',
      'first', issued_at + interval '2 hours', 0, observed_at
    ) returning * into entry;

    insert into seul.admin_audit_events
      (actor_member_id, origin, action, resource_type, resource_id, request_id)
    values (actor_id, 'member', 'authorize_media_upload', 'media_asset', entry.id, request_id);
  end if;

  perform seul.require_admin_token_expiry(expires_at);
  if entry.intent_expires_at <= clock_timestamp() then
    raise exception 'media intent cannot be replayed' using errcode = '55000';
  end if;
  return jsonb_build_object(
    'id', entry.id, 'account', entry.provider_account, 'publicId', entry.original_public_id,
    'protocol', entry.signing_protocol, 'keyRef', entry.signing_key_ref,
    'algorithm', entry.signing_algorithm, 'preset', entry.signing_preset,
    'timestamp', extract(epoch from entry.signature_issued_at)::bigint,
    'expiresAt', extract(epoch from entry.intent_expires_at)::bigint
  );
end;
$$;

revoke all on function seul.tick_media_signing_fixture(),
  seul.ensure_media_signing_fixture_job(), seul.edge_issue_media_fixture(uuid, uuid, text, bigint, uuid, text)
from public, anon, authenticated, service_role;
grant execute on function seul.edge_issue_media_fixture(uuid, uuid, text, bigint, uuid, text)
to seul_admin_edge;

commit;
