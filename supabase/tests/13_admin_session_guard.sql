begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(13);

insert into auth.users(id) values ('ca000000-0000-4000-8000-000000000001'),('ca000000-0000-4000-8000-000000000002');
insert into seul.admin_members(id,auth_user_id,role,status,activated_at,sessions_valid_after)
  values ('ca000000-0000-4000-8000-000000000011','ca000000-0000-4000-8000-000000000001','owner','active',now()-interval '2 hours',now()-interval '1 hour');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
  values ('ca000000-0000-4000-8000-000000000012','ca000000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal,created_at,not_after) values
  ('ca000000-0000-4000-8000-000000000013','ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000012','aal2',now()-interval '1 hour',null),
  ('ca000000-0000-4000-8000-000000000014','ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000012','aal2',now()-interval '1 minute',null),
  ('ca000000-0000-4000-8000-000000000015','ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000012','aal2',now()-interval '30 minutes',now()-interval '1 second'),
  ('ca000000-0000-4000-8000-000000000016','ca000000-0000-4000-8000-000000000002','ca000000-0000-4000-8000-000000000012','aal2',now(),null);

select is((select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal2')),'ca000000-0000-4000-8000-000000000011'::uuid,'current session with verified TOTP grants membership');
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000013','aal2')$q$, '42501', null, 'session at revocation boundary is rejected');
update auth.sessions set refreshed_at=now(),updated_at=now() where id='ca000000-0000-4000-8000-000000000013';
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000013','aal2')$q$, '42501', null, 'refresh cannot move the original session past the cutoff');
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000015','aal2')$q$, '42501', null, 'expired session is rejected');
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000016','aal2')$q$, '42501', null, 'session from another subject is rejected');
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000002','ca000000-0000-4000-8000-000000000016','aal2')$q$, '42501', null, 'account without administrative membership is rejected');
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal1')$q$, '42501', null, 'an old JWT at aal1 is rejected even if the stored session is aal2');
update auth.sessions set aal='aal1' where id='ca000000-0000-4000-8000-000000000014';
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal2')$q$, '42501', null, 'aal2 JWT cannot elevate an aal1 database session');
update auth.sessions set aal='aal2' where id='ca000000-0000-4000-8000-000000000014';
update auth.mfa_factors set status='unverified' where id='ca000000-0000-4000-8000-000000000012';
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal2')$q$, '42501', null, 'factor must remain verified');
update auth.mfa_factors set status='verified' where id='ca000000-0000-4000-8000-000000000012';
update seul.admin_members set mfa_status='recovery_required' where id='ca000000-0000-4000-8000-000000000011';
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal2')$q$, '42501', null, 'membership in recovery is rejected');
update seul.admin_members set mfa_status='ready',status='inactive',deactivated_at=now() where id='ca000000-0000-4000-8000-000000000011';
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal2')$q$, '42501', null, 'inactive membership is rejected');
update seul.admin_members set status='active',deactivated_at=null where id='ca000000-0000-4000-8000-000000000011';
delete from auth.sessions where id='ca000000-0000-4000-8000-000000000014';
select throws_ok($q$select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000014','aal2')$q$, '42501', null, 'removing original session invalidates a still-issued JWT');
grant usage on schema seul to authenticated;
select throws_ok($q$set local role authenticated; select seul.require_current_admin_session('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000013','aal2')$q$, '42501', null, 'authenticated has no direct EXECUTE');

select * from finish();
rollback;
