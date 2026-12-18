begin;

-- The durable cancellation belongs to the target, independent of a retry ID.
create or replace function seul.edge_reconcile_cancel(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  perform seul.require_recent_admin_owner(subject_id,session_id,aal,totp_at);
  if not exists (select 1 from seul.admin_audit_events e
    where e.action='cancel_invitation' and e.resource_type='admin_member'
      and e.resource_id=target_id) then
    raise exception 'cancellation not recorded' using errcode='55000';
  end if;
  perform seul.finish_admin_invitation_cancellation(target_id);
  perform seul.require_admin_token_expiry(expires_at);
  return null;
end;
$$;

-- A replay may report success only to a still-authorized session.
create or replace function seul.edge_complete_recovery(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare result jsonb;
begin
  result := seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'complete_recovery',null, correlation_id, null, null, null, null);
  if result = 'false'::jsonb then
    perform seul.edge_locked_session(subject_id,session_id,aal,totp_at,expires_at);
  end if;
  return result;
end;
$$;

create or replace function seul.edge_accept_invitation(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid, proof_hash bytea)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare result jsonb;
begin
  result := seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'accept_invitation',target_id, correlation_id, null, null, null, proof_hash);
  if result = 'false'::jsonb then
    perform seul.edge_locked_session(subject_id,session_id,aal,totp_at,expires_at);
  end if;
  return result;
end;
$$;

commit;
