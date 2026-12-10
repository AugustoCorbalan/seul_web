begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(37);

select has_pk('seul', 'admin_members', 'membership has its own stable primary key');

select fk_ok('seul', 'admin_members', array['auth_user_id'], 'auth', 'users', array['id']);

select fk_ok('seul', 'admin_members', array['invited_by_member_id'], 'seul', 'admin_members', array['id']);

select is((select count(*) from seul.admin_members), 0::bigint, 'seed has no administrative members');

-- Only the Auth primary key is required for these FK fixtures. Rollback removes them.
insert into auth.users (id) values ('ea000000-0000-4000-8000-000000000001'), ('ea000000-0000-4000-8000-000000000002'), ('ea000000-0000-4000-8000-000000000003');

select lives_ok($sql$insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000013', 'synthetic@example.test', now(), 'operator')$sql$, 'invitation before Auth identity');

select ok((select auth_user_id is null and status = 'invited' and mfa_status = 'ready' from seul.admin_members where id = 'ea000000-0000-4000-8000-000000000013'), 'invitation defaults and nullable Auth identity');

select throws_ok($sql$insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000014', 'Synthetic@example.test', now(), 'operator')$sql$, '23514', null, 'email must be lowercase');

select throws_ok($sql$insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000014', ' synthetic@example.test ', now(), 'operator')$sql$, '23514', null, 'email must be trimmed');

select throws_ok($sql$insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000014', 'synthetic@', now(), 'operator')$sql$, '23514', null, 'invalid email structure');

select throws_ok($sql$insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000014', 'synthetic@example.test', now(), 'operator')$sql$, '23505', null, 'duplicate pending email');

select throws_ok($sql$insert into seul.admin_members(role) values ('operator')$sql$, '23514', null, 'invited row requires invitation metadata');

select throws_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000011', null, 'owner', 'active', now())$sql$, '23514', null, 'active membership requires Auth identity');

select throws_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000011', 'ea000000-0000-4000-8000-000000000099', 'owner', 'active', now())$sql$, '23503', null, 'active membership references existing Auth identity');

select throws_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000011', 'ea000000-0000-4000-8000-000000000001', 'superadmin', 'active', now())$sql$, '23514', null, 'unapproved role');

select throws_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000011', 'ea000000-0000-4000-8000-000000000001', 'owner', 'pending', now())$sql$, '23514', null, 'unapproved status');

select lives_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000011', 'ea000000-0000-4000-8000-000000000001', 'owner', 'active', now())$sql$, 'first active owner');

select lives_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000012', 'ea000000-0000-4000-8000-000000000002', 'owner', 'active', now())$sql$, 'second active owner');

select is((select count(*) from seul.admin_members where role='owner' and status='active'), 2::bigint, 'multiple equal active owners');

select throws_ok($sql$insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000014', 'ea000000-0000-4000-8000-000000000001', 'admin', 'active', now())$sql$, '23505', null, 'one membership per Auth identity');

select throws_ok($sql$update seul.admin_members set auth_user_id='ea000000-0000-4000-8000-000000000003' where id='ea000000-0000-4000-8000-000000000011'$sql$, '23514', null, 'cannot rebind historical identity');

select throws_ok($sql$update seul.admin_members set auth_user_id=null where id='ea000000-0000-4000-8000-000000000011'$sql$, '23514', null, 'cannot detach historical identity');

select throws_ok($sql$delete from auth.users where id='ea000000-0000-4000-8000-000000000001'$sql$, '23503', null, 'Auth deletion cannot destroy referenced identity');

select throws_ok($sql$update seul.admin_members set status='inactive' where id='ea000000-0000-4000-8000-000000000011'$sql$, '23514', null, 'inactive requires deactivation timestamp');

select lives_ok($sql$update seul.admin_members set status='inactive',deactivated_at=now() where id='ea000000-0000-4000-8000-000000000011'$sql$, 'logical inactivation preserves identity');

select lives_ok($sql$update seul.admin_members set status='active',deactivated_at=null where id='ea000000-0000-4000-8000-000000000011'$sql$, 'same row can represent reactivation');

select throws_ok($sql$update seul.admin_members set status='cancelled' where id='ea000000-0000-4000-8000-000000000013'$sql$, '23514', null, 'cancelled requires timestamp');

select lives_ok($sql$update seul.admin_members set status='cancelled',cancelled_at=now() where id='ea000000-0000-4000-8000-000000000013'$sql$, 'cancelled invitation retained');

select lives_ok($sql$insert into seul.admin_members(id, invitation_email, invited_at, role) values ('ea000000-0000-4000-8000-000000000014', 'synthetic@example.test', now(), 'operator')$sql$, 'retry after cancellation');

select lives_ok($sql$update seul.admin_members set auth_user_id='ea000000-0000-4000-8000-000000000003',invited_by_member_id='ea000000-0000-4000-8000-000000000011' where id='ea000000-0000-4000-8000-000000000014'$sql$, 'later linking and inviter reference');

select lives_ok($sql$update auth.users set email='changed@example.test' where id='ea000000-0000-4000-8000-000000000003'$sql$, 'Auth email changes independently');

select is((select invitation_email::text from seul.admin_members where id='ea000000-0000-4000-8000-000000000014'), 'synthetic@example.test'::text, 'original invitation email retained');

select throws_ok($sql$update seul.admin_members set mfa_status='recovery_required' where id='ea000000-0000-4000-8000-000000000011'$sql$, '23514', null, 'MFA recovery requires session cutoff');

select lives_ok($sql$update seul.admin_members set mfa_status='recovery_required',sessions_valid_after=clock_timestamp() where id='ea000000-0000-4000-8000-000000000011'$sql$, 'MFA recovery state representable');

select is((select status from seul.admin_members where id='ea000000-0000-4000-8000-000000000011'), 'active'::text, 'MFA recovery independent of membership status');

select throws_ok($sql$update seul.admin_members set mfa_status='disabled' where id='ea000000-0000-4000-8000-000000000011'$sql$, '23514', null, 'invalid MFA status');

select throws_ok($sql$update seul.admin_members set activated_at=now() where id='ea000000-0000-4000-8000-000000000013'$sql$, '23514', null, 'cancelled invitation cannot have activation');

select throws_ok($sql$update seul.admin_members set cancelled_at=invited_at-interval '1 second' where id='ea000000-0000-4000-8000-000000000013'$sql$, '23514', null, 'cannot cancel before invitation');

select * from finish();
rollback;
