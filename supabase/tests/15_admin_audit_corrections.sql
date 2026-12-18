begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(7);

insert into auth.users(id,email,email_confirmed_at)
values ('ed000000-0000-4000-8000-000000000001','audit-owner@example.test',now()),('ed000000-0000-4000-8000-000000000005','audit-subject@example.test',now());
select seul.bootstrap_admin_owner('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000006');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values ('ed000000-0000-4000-8000-000000000004','ed000000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal,created_at)
values ('ed000000-0000-4000-8000-000000000002','ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000004','aal2',now());
select seul.register_admin_invitation('ed000000-0000-4000-8000-000000000001','audit-subject@example.test','operator','ed000000-0000-4000-8000-000000000003');
select seul.change_admin_member('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000003','bind_invitation','ed000000-0000-4000-8000-000000000003',null,'ed000000-0000-4000-8000-000000000005');
select seul.issue_admin_invitation_proof('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000003',decode(repeat('aa',32),'hex'));
create temporary table issued_proof as
select invitation_proof_expires_at from seul.admin_members where id='ed000000-0000-4000-8000-000000000003';
select seul.issue_admin_invitation_proof('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000003',decode(repeat('aa',32),'hex'));

select is((select count(*) from seul.admin_audit_events where action='issue_invitation_proof' and resource_id='ed000000-0000-4000-8000-000000000003'),1::bigint,'repeating the same proof does not duplicate issuance audit');
select is((select invitation_proof_expires_at from seul.admin_members where id='ed000000-0000-4000-8000-000000000003'),
  (select invitation_proof_expires_at from issued_proof),'repeating the same proof does not extend expiry');
select seul.issue_admin_invitation_proof('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000003',decode(repeat('bb',32),'hex'));
select is((select count(*) from seul.admin_audit_events where action='issue_invitation_proof' and resource_id='ed000000-0000-4000-8000-000000000003'
  and changes='{}'::jsonb and actor_member_id is not null),2::bigint,'each effective rotation is audited without proof or email');

select throws_ok($q$select seul.dispatch_admin_credential('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000002','aal2',null,
  floor(extract(epoch from clock_timestamp()))::bigint,'session')$q$,
  '42501',null,'credential expires at the exact JWT boundary');

create function pg_temp.delay_invite() returns trigger language plpgsql as $$
begin
  if new.invitation_email = 'slow-invite@example.test' then perform pg_sleep(2.2); end if;
  return new;
end;
$$;
create trigger audit_delay_invite before insert on seul.admin_members
for each row execute function pg_temp.delay_invite();

select throws_ok($q$select seul.dispatch_admin_credential('ed000000-0000-4000-8000-000000000001','ed000000-0000-4000-8000-000000000002','aal2',
  floor(extract(epoch from clock_timestamp()))::bigint,
  ceil(extract(epoch from clock_timestamp()))::bigint+1,'invite','ed000000-0000-4000-8000-000000000010',
  'ed000000-0000-4000-8000-000000000010','slow-invite@example.test','operator')$q$,
  '42501','administrative JWT expired','credential expiring during the mutation rolls it back');
select ok(not exists(select 1 from seul.admin_members where invitation_email='slow-invite@example.test'),
  'expired operation leaves no membership');
select ok(not exists(select 1 from seul.admin_audit_events where resource_id='ed000000-0000-4000-8000-000000000010'),
  'expired operation leaves no success audit');

select * from finish();
rollback;
