begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(27);
insert into auth.users(id) values ('da000000-0000-4000-8000-000000000001'),('da000000-0000-4000-8000-000000000002'),('da000000-0000-4000-8000-000000000003');
insert into seul.admin_members(id,auth_user_id,role,status,activated_at)
  values ('da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000001','owner','active',now()),('da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000002','admin','active',now()),('da000000-0000-4000-8000-000000000013','da000000-0000-4000-8000-000000000003','operator','active',now());
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
  values ('da000000-0000-4000-8000-000000000031','da000000-0000-4000-8000-000000000001','totp','verified',now(),now()),('da000000-0000-4000-8000-000000000032','da000000-0000-4000-8000-000000000002','totp','verified',now(),now()),('da000000-0000-4000-8000-000000000033','da000000-0000-4000-8000-000000000003','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal,created_at)
  values ('da000000-0000-4000-8000-000000000021','da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000031','aal2',now()),('da000000-0000-4000-8000-000000000022','da000000-0000-4000-8000-000000000002','da000000-0000-4000-8000-000000000032','aal2',now()),('da000000-0000-4000-8000-000000000023','da000000-0000-4000-8000-000000000003','da000000-0000-4000-8000-000000000033','aal2',now());

select ok(seul.admin_totp_is_recent(100,700), 'the exact ten-minute boundary is accepted');
select ok(not seul.admin_totp_is_recent(100,700.001), 'a fraction past ten minutes is rejected');
select ok(not seul.admin_totp_is_recent(701,700), 'future evidence is rejected');
select ok(not seul.admin_totp_is_recent(null,700), 'missing evidence is rejected');
select throws_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint-601,'da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'owner must reauthenticate recently');
select throws_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000002','da000000-0000-4000-8000-000000000022','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'admin cannot start recovery');
select throws_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000003','da000000-0000-4000-8000-000000000023','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'operator cannot start recovery');
select throws_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000022','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'another subject session does not convey evidence');
select throws_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'ordinary owner cannot recover itself');
select throws_ok($q$select seul.start_emergency_admin_mfa_recovery('da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000002','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'emergency must attest the target identity');
update seul.admin_members set role='owner' where id='da000000-0000-4000-8000-000000000012';
select throws_ok($q$select seul.start_emergency_admin_mfa_recovery('da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'emergency blocked while another owner is operational');
update seul.admin_members set role='admin' where id='da000000-0000-4000-8000-000000000012';

select lives_ok($q$select seul.execute_admin_sensitive('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'invite','da000000-0000-4000-8000-000000000041','da000000-0000-4000-8000-000000000041','test@example.test','operator')$q$,'owner can invite within the window');
select throws_ok($q$select seul.execute_admin_sensitive('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint-601,'cancel_invitation','da000000-0000-4000-8000-000000000041','da000000-0000-4000-8000-000000000041')$q$,'42501',null,'cancellation also requires recent verification');
select lives_ok($q$select seul.execute_admin_sensitive('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'cancel_invitation','da000000-0000-4000-8000-000000000041','da000000-0000-4000-8000-000000000041')$q$,'owner can cancel within the window');

select lives_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000090')$q$,'owner starts recovery');
select ok(not exists(select 1 from auth.sessions where id='da000000-0000-4000-8000-000000000022'), 'recovery removes target session');
select is((select count(*) from seul.admin_mfa_recovery_factors('da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000090')),1::bigint,'authorized worker sees factor before cutoff');
select is((select count(*) from seul.admin_mfa_recovery_factors('da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000091')),0::bigint,'wrong recovery id identifies no factors');
select throws_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000091')$q$,'55000',null,'a second recovery request does not advance the cutoff');
select lives_ok($q$select seul.start_admin_mfa_recovery('da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000021','aal2',floor(extract(epoch from clock_timestamp()))::bigint,'da000000-0000-4000-8000-000000000012','da000000-0000-4000-8000-000000000090')$q$,'recovery request retry is safe');
select throws_ok($q$select seul.complete_admin_mfa_recovery('da000000-0000-4000-8000-000000000002','da000000-0000-4000-8000-000000000022','aal2','da000000-0000-4000-8000-000000000090')$q$,'42501',null,'previous session cannot finish recovery');
select ok((select role='admin' and status='active' and mfa_status='recovery_required' from seul.admin_members where id='da000000-0000-4000-8000-000000000012'),'recovery does not modify the structural membership');
select lives_ok($q$select seul.start_emergency_admin_mfa_recovery('da000000-0000-4000-8000-000000000011','da000000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000091')$q$,'the only operational owner can use infrastructure recovery');
select is((select origin from seul.admin_audit_events where action='start_mfa_recovery' and request_id='da000000-0000-4000-8000-000000000091'),'emergency','emergency origin explicitly recorded');
insert into auth.users(id,email,email_confirmed_at) values ('da000000-0000-4000-8000-000000000004','pending@example.test',now());
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
  values ('da000000-0000-4000-8000-000000000034','da000000-0000-4000-8000-000000000004','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal,created_at) values ('da000000-0000-4000-8000-000000000024','da000000-0000-4000-8000-000000000004','da000000-0000-4000-8000-000000000034','aal2',now());
insert into seul.admin_members(id,auth_user_id,role,status,invitation_email,invited_at,invitation_proof_hash,invitation_proof_expires_at)
  values ('da000000-0000-4000-8000-000000000042','da000000-0000-4000-8000-000000000004','operator','invited','pending@example.test',now(),decode(repeat('ab',32),'hex'),now()+interval '1 hour');
select throws_ok($q$select seul.require_current_admin_session('da000000-0000-4000-8000-000000000004','da000000-0000-4000-8000-000000000024','aal2')$q$,
  '42501',null,'invited membership has no administrative authorization even at aal2');
select throws_ok($q$select seul.accept_admin_invitation_with_mfa('da000000-0000-4000-8000-000000000004','da000000-0000-4000-8000-000000000024','aal1','da000000-0000-4000-8000-000000000042','da000000-0000-4000-8000-000000000042',decode(repeat('ab',32),'hex'))$q$,
  '42501',null,'invitation completion requires an aal2 credential');
select ok(seul.accept_admin_invitation_with_mfa('da000000-0000-4000-8000-000000000004','da000000-0000-4000-8000-000000000024','aal2','da000000-0000-4000-8000-000000000042','da000000-0000-4000-8000-000000000042',decode(repeat('ab',32),'hex')),
  'verified TOTP and invitation proof activate the invited membership');
select * from finish();
rollback;
