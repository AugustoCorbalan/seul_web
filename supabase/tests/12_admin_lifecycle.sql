begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(64);

insert into auth.users (id, email, email_confirmed_at) values
  ('bb000000-0000-4000-8000-000000000001', 'owner@example.test', now()),
  ('bb000000-0000-4000-8000-000000000002', 'existing@example.test', now()),
  ('bb000000-0000-4000-8000-000000000003', 'other-identity@example.test', null);

select throws_ok($q$select seul.bootstrap_admin_owner('bb000000-0000-4000-8000-000000000003','bb000000-0000-4000-8000-000000000050')$q$, '22023', null, 'bootstrap requires a confirmed identity');

select throws_ok($q$select seul.bootstrap_admin_owner('bb000000-0000-4000-8000-000000000001',null)$q$, '23502', null, 'audit failure aborts bootstrap');

select ok((select not exists (select 1 from seul.admin_members)), 'failed audit rolled membership back');

select lives_ok($q$select seul.bootstrap_admin_owner('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000050')$q$, 'bootstrap succeeds once');

select ok((select count(*)=1 from seul.admin_audit_events where origin='bootstrap' and actor_member_id is null), 'bootstrap has explicit infrastructure origin');

select throws_ok($q$select seul.bootstrap_admin_owner('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000051')$q$, '55000', null, 'duplicate bootstrap denied');

select throws_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000003','fixture@example.test','admin','bb000000-0000-4000-8000-000000000011')$q$, '42501', null, 'unknown actor denied');

select throws_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','fixture@example.test','superuser','bb000000-0000-4000-8000-000000000011')$q$, '22023', null, 'invalid role rejected');

select throws_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','owner@example.test','admin','bb000000-0000-4000-8000-000000000011')$q$, '55000', null, 'existing administrative membership cannot be invited');

select lives_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001',' Fixture@example.test ','admin','bb000000-0000-4000-8000-000000000011')$q$, 'owner records normalized invitation');

select lives_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','fixture@example.test','admin','bb000000-0000-4000-8000-000000000011')$q$, 'same invitation is replayable');

select throws_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','fixture@example.test','owner','bb000000-0000-4000-8000-000000000011')$q$, '23505', null, 'request reuse cannot change role');

select throws_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','fixture@example.test','admin','bb000000-0000-4000-8000-000000000012')$q$, '23505', null, 'pending duplicate rejected');

select ok((select recipient='fixture@example.test' and identity_id is null and not confirmed from seul.prepare_admin_invitation('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011')), 'preflight supports an invitation without identity');

update auth.users set email='fixture@example.test',email_confirmed_at=null where id='bb000000-0000-4000-8000-000000000002';

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','bind_invitation','bb000000-0000-4000-8000-000000000011',null,'bb000000-0000-4000-8000-000000000002')$q$, '42501', null, 'matching email alone is insufficient to bind');

update auth.users set email_confirmed_at=now() where id='bb000000-0000-4000-8000-000000000002';

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','bind_invitation','bb000000-0000-4000-8000-000000000011',null,'bb000000-0000-4000-8000-000000000002')$q$, 'bind confirmed shared Auth identity without overwriting provenance');

select ok(not (select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','bind_invitation','bb000000-0000-4000-8000-000000000011',null,'bb000000-0000-4000-8000-000000000002')), 'binding replay does not mutate');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000003','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000011')$q$, '42501', null, 'second identity cannot accept');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000011')$q$, '42501', null, 'confirmed recipient still requires an independent proof');

select seul.issue_admin_invitation_proof('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011',sha256(convert_to('bb000000-0000-4000-8000-000000000011:'||repeat('a',64),'UTF8')));

update seul.admin_members set invitation_proof_expires_at=clock_timestamp()-interval '1 second' where id='bb000000-0000-4000-8000-000000000011';

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000011',null,null,sha256(convert_to('bb000000-0000-4000-8000-000000000011:'||repeat('a',64),'UTF8')))$q$, '42501', null, 'expired proof is rejected');

select seul.issue_admin_invitation_proof('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011',sha256(convert_to('bb000000-0000-4000-8000-000000000011:'||repeat('c',64),'UTF8')));

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000011',null,null,sha256(convert_to('bb000000-0000-4000-8000-000000000011:'||repeat('b',64),'UTF8')))$q$, '42501', null, 'incorrect proof is rejected');

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000011',null,null,sha256(convert_to('bb000000-0000-4000-8000-000000000011:'||repeat('c',64),'UTF8')))$q$, 'confirmed recipient consumes the proof');

select ok((select invitation_proof_hash is null from seul.admin_members where id='bb000000-0000-4000-8000-000000000011'), 'proof is removed atomically');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000060',null,null,sha256(convert_to('bb000000-0000-4000-8000-000000000011:'||repeat('c',64),'UTF8')))$q$, '55000', null, 'consumed proof cannot be used with another request');

select ok(not (select seul.change_admin_member('bb000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000011','accept_invitation','bb000000-0000-4000-8000-000000000011')), 'acceptance replay does not mutate');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','cancel_invitation','bb000000-0000-4000-8000-000000000055')$q$, '55000', null, 'accepted invitation cannot be cancelled');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002',(select id from seul.admin_members where auth_user_id='bb000000-0000-4000-8000-000000000001'),'change_role','bb000000-0000-4000-8000-000000000052','operator')$q$, '42501', null, 'admin cannot change roles');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001',(select id from seul.admin_members where auth_user_id='bb000000-0000-4000-8000-000000000001'),'change_role','bb000000-0000-4000-8000-000000000052','admin')$q$, '23514', null, 'last owner cannot be demoted');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001',(select id from seul.admin_members where auth_user_id='bb000000-0000-4000-8000-000000000001'),'deactivate','bb000000-0000-4000-8000-000000000052')$q$, '23514', null, 'last owner cannot be deactivated');

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','change_role','bb000000-0000-4000-8000-000000000052','owner')$q$, 'promote a second owner');

select ok(not (select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','change_role','bb000000-0000-4000-8000-000000000052','owner')), 'role replay does not mutate');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','change_role','bb000000-0000-4000-8000-000000000052','admin')$q$, '23505', null, 'role key cannot be reused with different payload');

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','deactivate','bb000000-0000-4000-8000-000000000053')$q$, 'deactivate member');

select ok((select status='inactive' and sessions_valid_after is not null and auth_user_id='bb000000-0000-4000-8000-000000000002' from seul.admin_members where id='bb000000-0000-4000-8000-000000000011'), 'deactivation keeps identity and cuts sessions');

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000002',(select id from seul.admin_members where auth_user_id='bb000000-0000-4000-8000-000000000001'),'change_role','bb000000-0000-4000-8000-000000000057','operator')$q$, '42501', null, 'inactive owner denied');

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','reactivate','bb000000-0000-4000-8000-000000000054')$q$, 'reactivate existing membership');

select ok((select status='active' and sessions_valid_after is not null and auth_user_id='bb000000-0000-4000-8000-000000000002' from seul.admin_members where id='bb000000-0000-4000-8000-000000000011'), 'reactivation retains identity and cutoff');

select ok(not (select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','deactivate','bb000000-0000-4000-8000-000000000053')), 'old request cannot deactivate a reactivated owner');

select ok((select status='active' from seul.admin_members where id='bb000000-0000-4000-8000-000000000011'), 'stale replay had no effect');

select lives_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','other@example.test','operator','bb000000-0000-4000-8000-000000000012')$q$, 'second intent recorded');

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000012','cancel_invitation','bb000000-0000-4000-8000-000000000012')$q$, 'cancel pending invitation');

select throws_ok($q$select * from seul.prepare_admin_invitation('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000012')$q$, '55000', null, 'cancelled invitation cannot be sent');

select lives_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','other@example.test','operator','bb000000-0000-4000-8000-000000000013')$q$, 'new intent preserves cancelled history');

select ok(not exists (select 1 from seul.admin_members where id='bb000000-0000-4000-8000-000000000012'), 'undispatched invitation is physically deleted');

select ok(not seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000012','cancel_invitation','bb000000-0000-4000-8000-000000000012'), 'cancel retry works after deleting the membership');

select is((select count(*) from seul.admin_audit_events where resource_id='bb000000-0000-4000-8000-000000000012' and action in ('register_invitation','cancel_invitation')), 2::bigint, 'creation and cancellation events survive deletion');

select throws_ok($q$select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','other@example.test','operator','bb000000-0000-4000-8000-000000000012')$q$, '23505', null, 'cancelled correlation cannot be reused');

select ok((select invitation_auth_started_at is not null from seul.admin_members where id='bb000000-0000-4000-8000-000000000011'), 'provider preparation records dispatch risk');

select lives_ok($q$select * from seul.prepare_admin_invitation('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000013')$q$, 'dispatch prepared for the replacement invitation');

select lives_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000013','cancel_invitation','bb000000-0000-4000-8000-000000000013')$q$, 'cancel after dispatch preparation and before binding');

select ok((select status='cancelled' and auth_user_id is null from seul.admin_members where id='bb000000-0000-4000-8000-000000000013'), 'uncertain provider work remains fenced');

select throws_ok($q$select * from seul.prepare_admin_invitation('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000013')$q$, '55000', null, 'fenced invitation cannot go through preparation again');

select ok(seul.finish_admin_invitation_cancellation('bb000000-0000-4000-8000-000000000013'), 'cancel cleanup removes the pending record');

select ok(not seul.finish_admin_invitation_cancellation('bb000000-0000-4000-8000-000000000013'), 'cleanup retry is idempotent');

select throws_ok($q$insert into auth.users(id,email,raw_app_meta_data) values ('bb000000-0000-4000-8000-000000000013','other@example.test',jsonb_build_object('seul_invitation_id','bb000000-0000-4000-8000-000000000013'))$q$, '42501', null, 'late provider insert fails even after cleanup');

select ok((select count(*)=13 from seul.admin_audit_events), 'audit includes only effective changes');

select seul.register_admin_invitation('bb000000-0000-4000-8000-000000000001','linked@example.test','operator','bb000000-0000-4000-8000-000000000031');
select * from seul.prepare_admin_invitation('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000031');
insert into auth.users(id,email,raw_app_meta_data) values
 ('bb000000-0000-4000-8000-000000000031','linked@example.test',jsonb_build_object('seul_invitation_id','bb000000-0000-4000-8000-000000000031'));
insert into auth.identities(provider_id,user_id,provider,identity_data) values
 ('bb000000-0000-4000-8000-000000000031','bb000000-0000-4000-8000-000000000031','email','{}');
create table public.admin_test_identity_link (user_id uuid references auth.users(id) on delete cascade);
insert into public.admin_test_identity_link values ('bb000000-0000-4000-8000-000000000031');
select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000031','cancel_invitation','bb000000-0000-4000-8000-000000000031');

select ok((select failure_sqlstate is null from seul.reconcile_admin_invitation_cancellations(1)
  where invitation_id='bb000000-0000-4000-8000-000000000031'), 'batch cleanup finishes for an originally provisioned identity that has acquired a business link');

select ok(exists(select 1 from public.admin_test_identity_link where user_id='bb000000-0000-4000-8000-000000000031'), 'unknown cascading relationship and account are preserved');

select ok(not exists(select 1 from seul.admin_members where id='bb000000-0000-4000-8000-000000000031'), 'shared identity does not retain cancelled membership');

create function pg_temp.reject_test_audit() returns trigger language plpgsql as $$ begin raise exception 'audit unavailable' using errcode = '54000'; end; $$;

create trigger reject_test_audit before insert on seul.admin_audit_events for each row execute function pg_temp.reject_test_audit();

select throws_ok($q$select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','change_role','bb000000-0000-4000-8000-000000000058','operator')$q$, '54000', null, 'audit error aborts an existing membership change');

select ok((select role='owner' from seul.admin_members where id='bb000000-0000-4000-8000-000000000011'), 'role unchanged after audit failure');

grant usage on schema seul to authenticated, service_role, anon;

select throws_ok($q$set local role authenticated; select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','deactivate','bb000000-0000-4000-8000-000000000059')$q$, '42501', null, 'authenticated denied EXECUTE even with schema usage');

select throws_ok($q$set local role service_role; select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','deactivate','bb000000-0000-4000-8000-000000000059')$q$, '42501', null, 'service_role denied EXECUTE even with schema usage');

select throws_ok($q$set local role anon; select seul.change_admin_member('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000011','deactivate','bb000000-0000-4000-8000-000000000059')$q$, '42501', null, 'anon denied EXECUTE even with schema usage');

select * from finish();
rollback;
