begin;

-- Provision LOGIN and its password out of band.
do $$
begin
  if not exists (select 1 from pg_roles where rolname='seul_admin_edge') then
    create role seul_admin_edge nologin noinherit nosuperuser nobypassrls
      nocreaterole nocreatedb noreplication;
  end if;
  if exists (select 1 from pg_roles where rolname='seul_admin_edge' and
    (rolinherit or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))
    or exists (select 1 from pg_auth_members where member='seul_admin_edge'::regrole
      or (roleid='seul_admin_edge'::regrole and member<>'postgres'::regrole)) then
    raise exception 'unexpected administrative connection role privileges';
  end if;
end;
$$;
grant usage on schema seul to seul_admin_edge;

-- Each capability fixes one operation. Edge cannot select an internal operation by name.
create function seul.edge_invite(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid, recipient text, requested_role text)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'invite',target_id, correlation_id, recipient, requested_role, null, null);
end;
$$;

create function seul.edge_resend(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'resend',target_id, correlation_id, null, null, null, null);
end;
$$;

create function seul.edge_cancel_invitation(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'cancel_invitation',target_id, correlation_id, null, null, null, null);
end;
$$;

-- This capability is separate so a failed cleanup cannot undo revocation.
create function seul.edge_reconcile_cancel(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  perform seul.require_recent_admin_owner(subject_id,session_id,aal,totp_at);
  if not exists (select 1 from seul.admin_audit_events e
    where e.action='cancel_invitation' and e.resource_type='admin_member'
      and e.resource_id=target_id and e.request_id=correlation_id) then
    raise exception 'cancellation not recorded' using errcode='55000';
  end if;
  perform seul.finish_admin_invitation_cancellation(target_id);
  perform seul.require_admin_token_expiry(expires_at);
  return null;
end;
$$;

create function seul.edge_change_role(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid, requested_role text)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'change_role',target_id, correlation_id, null, requested_role, null, null);
end;
$$;

create function seul.edge_deactivate(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'deactivate',target_id, correlation_id, null, null, null, null);
end;
$$;

create function seul.edge_reactivate(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'reactivate',target_id, correlation_id, null, null, null, null);
end;
$$;

create function seul.edge_prepare_invitation(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'prepare_invitation',target_id, null, null, null, null, null);
end;
$$;

create function seul.edge_bind_invitation(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, identity_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'bind_invitation',target_id, null, null, null, identity_id, null);
end;
$$;

create function seul.edge_issue_invitation_proof(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, proof_hash bytea)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'issue_invitation_proof',target_id, null, null, null, null, proof_hash);
end;
$$;

create function seul.edge_accept_invitation(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid, proof_hash bytea)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'accept_invitation',target_id, correlation_id, null, null, null, proof_hash);
end;
$$;

create function seul.edge_start_recovery(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, target_id uuid, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare result jsonb;
begin
  perform seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'start_recovery',target_id, correlation_id, null, null, null, null);
  select coalesce(jsonb_agg(jsonb_build_object('user_id',f.user_id,'factor_id',f.factor_id)),'[]'::jsonb)
    into result from seul.admin_mfa_recovery_factors(target_id,correlation_id) f;
  perform seul.require_admin_token_expiry(expires_at);
  return result;
end;
$$;

create function seul.edge_complete_recovery(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, correlation_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
begin
  return seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'complete_recovery',null, correlation_id, null, null, null, null);
end;
$$;

create function seul.edge_self(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare membership seul.admin_members;
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  select m.* into membership from seul.admin_members m where m.auth_user_id=subject_id;
  if not exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=session_id and s.user_id=subject_id and s.oauth_client_id is null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
      and (s.not_after is null or s.not_after>clock_timestamp())
      and (membership.sessions_valid_after is null or s.created_at>membership.sessions_valid_after)
    for share of s,u
  ) then return jsonb_build_object('state','revoked'); end if;
  perform seul.require_admin_token_expiry(expires_at);
  if membership.id is null or membership.status='cancelled' then return jsonb_build_object('state','none'); end if;
  if membership.status='invited' then return jsonb_build_object('state','invited'); end if;
  if membership.status='inactive' then return jsonb_build_object('state','inactive'); end if;
  if membership.mfa_status='recovery_required' then return jsonb_build_object('state','recover_mfa'); end if;
  if aal is distinct from 'aal2' then return jsonb_build_object('state','mfa_required'); end if;
  perform seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'session');
  return jsonb_build_object('state','active','id',membership.id,'role',membership.role,
    'permissions',case when membership.role='owner' then
      jsonb_build_array('members:read','audit:read','members:manage') else '[]'::jsonb end);
end;
$$;

create function seul.edge_locked_session(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint)
returns uuid language plpgsql volatile security invoker set search_path=pg_catalog,pg_temp as $$
begin
  perform seul.lock_admin_lifecycle();
  perform 1 from auth.sessions s join auth.users u on u.id=s.user_id
    join auth.mfa_factors f on f.id=s.factor_id and f.user_id=u.id
    where s.id=session_id and s.user_id=subject_id for share of s,u,f;
  return (seul.dispatch_admin_credential(subject_id,session_id,aal,totp_at,expires_at,'session') #>> '{}')::uuid;
end;
$$;
revoke all on function seul.edge_locked_session(uuid,uuid,text,bigint,bigint) from public,anon,authenticated,service_role,seul_admin_edge;

create function seul.edge_members(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, page integer, page_size integer)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare actor uuid; result jsonb;
begin
  if page is null or page not between 1 and 1000 or page_size is null or page_size not between 1 and 50 then
    raise exception 'invalid pagination' using errcode='22023';
  end if;
  actor := seul.edge_locked_session(subject_id,session_id,aal,totp_at,expires_at);
  if not exists (select 1 from seul.admin_members where id=actor and role='owner') then
    raise exception 'administrative access denied' using errcode='42501';
  end if;
  select jsonb_build_object('items',coalesce(jsonb_agg(q.dto order by q.position desc,q.id desc),'[]'::jsonb),
    'page',page,'pageSize',page_size) into result
  from (select t.id,t.created_at as position,jsonb_build_object('id',t.id,'role',t.role,'status',t.status,'mfaStatus',t.mfa_status,'invitationEmail',t.invitation_email,'createdAt',t.created_at,'activatedAt',t.activated_at) dto from seul.admin_members t
    order by t.created_at desc,t.id desc limit page_size offset ((page-1)*page_size)) q;
  perform seul.require_admin_token_expiry(expires_at);
  return result;
end;
$$;

create function seul.edge_audit(subject_id uuid, session_id uuid, aal text, totp_at bigint, expires_at bigint, page integer, page_size integer)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare actor uuid; result jsonb;
begin
  if page is null or page not between 1 and 1000 or page_size is null or page_size not between 1 and 50 then
    raise exception 'invalid pagination' using errcode='22023';
  end if;
  actor := seul.edge_locked_session(subject_id,session_id,aal,totp_at,expires_at);
  if not exists (select 1 from seul.admin_members where id=actor and role='owner') then
    raise exception 'administrative access denied' using errcode='42501';
  end if;
  select jsonb_build_object('items',coalesce(jsonb_agg(q.dto order by q.position desc,q.id desc),'[]'::jsonb),
    'page',page,'pageSize',page_size) into result
  from (select t.id,t.occurred_at as position,jsonb_build_object('id',t.id,'actorId',t.actor_member_id,'origin',t.origin,'action',t.action,'resourceType',t.resource_type,'resourceId',t.resource_id,'requestId',t.request_id,'occurredAt',t.occurred_at,'changes',t.changes) dto from seul.admin_audit_events t
    order by t.occurred_at desc,t.id desc limit page_size offset ((page-1)*page_size)) q;
  perform seul.require_admin_token_expiry(expires_at);
  return result;
end;
$$;

revoke all on function
  seul.edge_invite(uuid,uuid,text,bigint,bigint,uuid,uuid,text,text),
  seul.edge_resend(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_cancel_invitation(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_reconcile_cancel(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_change_role(uuid,uuid,text,bigint,bigint,uuid,uuid,text),
  seul.edge_deactivate(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_reactivate(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_prepare_invitation(uuid,uuid,text,bigint,bigint,uuid),
  seul.edge_bind_invitation(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_issue_invitation_proof(uuid,uuid,text,bigint,bigint,uuid,bytea),
  seul.edge_accept_invitation(uuid,uuid,text,bigint,bigint,uuid,uuid,bytea),
  seul.edge_start_recovery(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_complete_recovery(uuid,uuid,text,bigint,bigint,uuid),
  seul.edge_self(uuid,uuid,text,bigint,bigint),
  seul.edge_members(uuid,uuid,text,bigint,bigint,integer,integer),
  seul.edge_audit(uuid,uuid,text,bigint,bigint,integer,integer)
from public,anon,authenticated,service_role;

grant execute on function
  seul.edge_invite(uuid,uuid,text,bigint,bigint,uuid,uuid,text,text),
  seul.edge_resend(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_cancel_invitation(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_reconcile_cancel(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_change_role(uuid,uuid,text,bigint,bigint,uuid,uuid,text),
  seul.edge_deactivate(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_reactivate(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_prepare_invitation(uuid,uuid,text,bigint,bigint,uuid),
  seul.edge_bind_invitation(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_issue_invitation_proof(uuid,uuid,text,bigint,bigint,uuid,bytea),
  seul.edge_accept_invitation(uuid,uuid,text,bigint,bigint,uuid,uuid,bytea),
  seul.edge_start_recovery(uuid,uuid,text,bigint,bigint,uuid,uuid),
  seul.edge_complete_recovery(uuid,uuid,text,bigint,bigint,uuid),
  seul.edge_self(uuid,uuid,text,bigint,bigint),
  seul.edge_members(uuid,uuid,text,bigint,bigint,integer,integer),
  seul.edge_audit(uuid,uuid,text,bigint,bigint,integer,integer)
to seul_admin_edge;

commit;
