begin;

do $$ begin
  if not exists(select 1 from pg_roles where rolname='seul_media_worker') then
    create role seul_media_worker nologin noinherit;
  end if;
end $$;
grant usage on schema seul to seul_media_worker;

alter table seul.media_assets
  add column worker_token uuid,
  add column worker_until timestamptz,
  add column worker_kind text,
  add column commercial_retired_at timestamptz,
  add constraint media_worker_lease check (
    num_nonnulls(worker_token,worker_until,worker_kind)=0 or (
      num_nonnulls(worker_token,worker_until,worker_kind)=3 and isfinite(worker_until)
      and provider_account='seul-media-fixture' and worker_kind in ('upload','publication','deletion')
      and reconcile_execution_token is null and publish_execution_token is null and delete_token is null));
create index media_worker_token_idx on seul.media_assets(worker_token) where worker_token is not null;

alter table seul.media_assets drop constraint media_assets_publish_obligation,
  add constraint media_assets_publish_obligation check (
    publish_reconcile_attempts>=0 and (
      (publish_reconcile_next_at is null and publish_reconcile_attempts=0
        and lifecycle_state is distinct from 'publish_pending')
      or (publish_reconcile_next_at is not null and isfinite(publish_reconcile_next_at)
        and provider='cloudinary' and commercial_public_id is not null
        and (lifecycle_state in ('publish_pending','delete_pending','deleted')
          or (lifecycle_state='verified' and commercial_retired_at is not null)))));

create function seul.guard_media_worker() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if old.commercial_retired_at is not null and
     (new.commercial_retired_at is distinct from old.commercial_retired_at
       or new.lifecycle_state in ('publish_pending','published')) then
    raise exception 'commercial Public ID is retired' using errcode='55000';
  end if;
  if old.worker_until > clock_timestamp() and new.worker_token is not distinct from old.worker_token then
    raise exception 'media reconciliation lease is active' using errcode='55000';
  end if;
  if old.worker_until <= clock_timestamp() and new.worker_token is not distinct from old.worker_token then
    new.worker_token := null;
    new.worker_until := null;
    new.worker_kind := null;
  end if;
  return new;
end;
$$;
create trigger guard_media_worker before update on seul.media_assets
for each row execute function seul.guard_media_worker();

create function seul.media_worker_claim() returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  token uuid := gen_random_uuid();
  batch jsonb;
begin
  perform pg_advisory_xact_lock(1937054831,2);
  if exists(select 1 from seul.media_assets where worker_until>clock_timestamp()) then
    return '[]'::jsonb;
  end if;
  with candidates as (
    select m.id, case
      when m.delete_next_at<=clock_timestamp() then 'deletion'
      when m.publish_reconcile_next_at<=clock_timestamp() and m.lifecycle_state<>'delete_pending' then 'publication'
      when m.reconcile_next_at<=clock_timestamp() then 'upload'
    end kind
    from seul.media_assets m
    where m.provider_account='seul-media-fixture'
      and (m.delete_next_at<=clock_timestamp() or
        (m.publish_reconcile_next_at<=clock_timestamp() and m.lifecycle_state<>'delete_pending')
        or m.reconcile_next_at<=clock_timestamp())
      and coalesce(m.worker_until<=clock_timestamp(),true)
      and coalesce(m.delete_lease_until<=clock_timestamp(),true)
      and coalesce(m.publish_lease_until<=clock_timestamp(),true)
      and coalesce(m.reconcile_lease_until<=clock_timestamp(),true)
    order by least(m.delete_next_at,m.publish_reconcile_next_at,m.reconcile_next_at),m.id
    limit 20 for update skip locked
  ), claimed as (
    update seul.media_assets m set worker_token=token,worker_until=clock_timestamp()+interval '90 seconds',
      worker_kind=c.kind,delete_token=null,delete_lease_until=null,publish_execution_token=null,
      publish_lease_until=null,reconcile_execution_token=null,reconcile_lease_until=null
    from candidates c where m.id=c.id returning m.id,m.worker_kind
  ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',worker_kind,'token',token)),'[]') into batch from claimed;
  return batch;
end;
$$;

create function seul.media_worker_expected(token uuid, after_id uuid) returns jsonb
language sql security definer set search_path=pg_catalog,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(page) order by id),'[]') from (
    select m.id,m.lifecycle_state,m.original_public_id,m.original_asset_id,m.original_version,
      m.commercial_public_id,m.commercial_asset_id,m.commercial_version,m.commercial_retired_at,m.signature_expires_at,
      m.worker_token=token as claimed,m.worker_kind,
      exists(select 1 from seul.product_images where media_asset_id=m.id)
        or exists(select 1 from seul.size_guides where media_asset_id=m.id) as referenced
    from seul.media_assets m where m.provider_account='seul-media-fixture'
      and (after_id is null or m.id>after_id)
      and exists(select 1 from seul.media_assets w where w.worker_token=token and w.worker_until>clock_timestamp())
    order by m.id limit 100
  ) page;
$$;

create function seul.media_worker_finish(media_id uuid, token uuid, outcome text)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  m seul.media_assets;
  stamp timestamptz := clock_timestamp();
  delay interval;
begin
  if outcome is null or outcome not in ('verified','retry') then
    raise exception 'invalid worker outcome' using errcode='22023';
  end if;
  select a.* into m from seul.media_assets a where a.id=media_id and a.worker_token=token
    and a.worker_until>clock_timestamp() for update;
  if not found or m.worker_until<=clock_timestamp() then return false; end if;
  update seul.media_assets set worker_token=null,worker_until=null,worker_kind=null where id=m.id;
  if m.worker_kind='upload' then
    delay := make_interval(mins=>least(60,5*(1<<least(m.reconcile_attempts,4))));
    if outcome='retry' then
      update seul.media_assets set reconcile_next_at=stamp+delay,
        reconcile_attempts=least(30,m.reconcile_attempts)+1 where id=m.id;
    elsif m.reconcile_phase='first' then
      update seul.media_assets set reconcile_phase='final',reconcile_first_completed_at=stamp,
        reconcile_next_at=greatest(stamp,m.signature_issued_at+interval '24 hours'),
        reconcile_attempts=0 where id=m.id;
    else
      update seul.media_assets set reconcile_phase='complete',reconcile_final_completed_at=stamp,
        reconcile_next_at=null,reconcile_attempts=0 where id=m.id;
    end if;
  elsif m.worker_kind='publication' then
    delay := make_interval(mins=>least(60,5*(1<<least(m.publish_reconcile_attempts,4))));
    update seul.media_assets set
      lifecycle_state=case when outcome='verified' and m.lifecycle_state='publish_pending' then 'verified' else m.lifecycle_state end,
      commercial_retired_at=case when outcome='verified' then coalesce(m.commercial_retired_at,stamp) else m.commercial_retired_at end,
      publish_reconcile_next_at=case when outcome='verified' and m.commercial_retired_at is null
        then stamp+interval '24 hours' when outcome='verified' then null else stamp+delay end,
      publish_reconcile_attempts=case when outcome='verified' then 0 else least(30,m.publish_reconcile_attempts)+1 end
    where id=m.id;
  else
    delay := make_interval(mins=>least(60,5*(1<<least(m.delete_attempts,4))));
    update seul.media_assets set
      lifecycle_state=case when outcome='verified' then 'deleted' else m.lifecycle_state end,
      original_absent_at=case when outcome='verified' then coalesce(m.original_absent_at,stamp) else m.original_absent_at end,
      commercial_absent_at=case when outcome='verified' and m.commercial_public_id is not null
        then coalesce(m.commercial_absent_at,stamp) else m.commercial_absent_at end,
      deleted_at=case when outcome='verified' then stamp else m.deleted_at end,
      delete_next_at=case when outcome='verified' then null else stamp+delay end,
      delete_attempts=case when outcome='verified' then 0 else least(30,m.delete_attempts)+1 end
    where id=m.id;
  end if;
  insert into seul.admin_audit_events(origin,action,resource_type,resource_id,request_id)
  values ('system','reconcile_media_'||m.worker_kind||'_'||outcome,'media_asset',m.id,m.issuance_key);
  return true;
end;
$$;

-- Preserve the fixture-only callback for isolated C.1–C.4 regression suites.
alter function seul.tick_media_signing_fixture() rename to tick_media_without_worker_fixture;
create function seul.tick_media_signing_fixture() returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare endpoint text; secret text;
begin
  perform pg_advisory_xact_lock(1937054831,2);
  if exists(select 1 from pg_extension where extname='supabase_vault') then
    select decrypted_secret into endpoint from vault.decrypted_secrets where name='seul_media_worker_url';
    select decrypted_secret into secret from vault.decrypted_secrets where name='seul_media_worker_key';
  end if;
  if endpoint is null and secret is null then
    perform seul.tick_media_without_worker_fixture();
    return;
  end if;
  if endpoint is null or endpoint !~ '^https?://[a-zA-Z0-9.:-]+/functions/v1/media-reconcile$'
    or secret is null or length(secret)<32 then raise exception 'invalid media worker settings'; end if;
  if not exists(select 1 from seul.media_assets where provider='cloudinary'
      and (reconcile_phase<>'complete' or publish_reconcile_next_at is not null or delete_next_at is not null)) then
    if exists(select 1 from cron.job where jobname='seul-media-signing-fixture') then
      perform cron.unschedule('seul-media-signing-fixture');
    end if;
  elsif exists(select 1 from seul.media_assets where provider_account='seul-media-fixture'
     and (reconcile_next_at<=clock_timestamp() or publish_reconcile_next_at<=clock_timestamp()
       or delete_next_at<=clock_timestamp())) then
    perform net.http_post(url=>endpoint,headers=>jsonb_build_object('Authorization','Bearer '||secret,
      'X-Seul-Dispatch-At',floor(extract(epoch from clock_timestamp()))::text,
      'Content-Type','application/json'),body=>'{}'::jsonb,timeout_milliseconds=>75000);
  end if;
end;
$$;

revoke execute on function seul.guard_media_worker(),seul.tick_media_signing_fixture(),
  seul.tick_media_without_worker_fixture(),seul.media_worker_claim(),
  seul.media_worker_expected(uuid,uuid),seul.media_worker_finish(uuid,uuid,text)
from public,anon,authenticated,service_role;
grant execute on function seul.media_worker_claim(),seul.media_worker_expected(uuid,uuid),
  seul.media_worker_finish(uuid,uuid,text) to seul_media_worker;

commit;
