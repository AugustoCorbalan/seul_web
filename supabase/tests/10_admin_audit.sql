begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(27);

select has_pk('seul', 'admin_audit_events', 'audit event primary key');

select fk_ok('seul', 'admin_audit_events', array['actor_member_id'], 'seul', 'admin_members', array['id']);

select is((select count(*) from seul.admin_audit_events), 0::bigint, 'seed has no audit events');

-- Only the Auth primary key is required for these FK fixtures. Rollback removes them.
insert into auth.users (id) values ('ea000000-0000-4000-8000-000000000001'), ('ea000000-0000-4000-8000-000000000002'), ('ea000000-0000-4000-8000-000000000003');

insert into seul.admin_members(id, auth_user_id, role, status, activated_at) values ('ea000000-0000-4000-8000-000000000011', 'ea000000-0000-4000-8000-000000000001', 'owner', 'active', now());

select lives_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{"role_before":"operator","role_after":"admin"}')$sql$, 'audited member with allowlisted change');

select lives_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('bootstrap',null,'member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, 'bootstrap audit without fictitious actor');

select lives_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('emergency',null,'member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, 'emergency audit without fictitious actor');

select lives_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('system',null,'member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, 'system audit without fictitious actor');

select ok((select bool_and(occurred_at is not null) from seul.admin_audit_events), 'server timestamps assigned');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member',null,'member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23514', null, 'member action requires actor');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('unknown',null,'member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23514', null, 'unknown audit origin');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('bootstrap','ea000000-0000-4000-8000-000000000011','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23514', null, 'infrastructure origin excludes member actor');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000099','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23503', null, 'actor must exist');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','[]')$sql$, '23514', null, 'changes must be an object');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{"password":"synthetic"}')$sql$, '23514', null, 'unapproved keys rejected');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{"role_after":{"token":"synthetic"}}')$sql$, '23514', null, 'sensitive nested metadata rejected');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','member_example','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{"role_after":null}')$sql$, '23514', null, 'null role value rejected');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','INVALID ACTION','admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23514', null, 'invalid action syntax');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','valid','Invalid resource','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23514', null, 'invalid resource type');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011',null,'admin_member','ea000000-0000-4000-8000-000000000011','ea000000-0000-4000-8000-000000000021','{}')$sql$, '23502', null, 'action required');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','valid','admin_member',null,'ea000000-0000-4000-8000-000000000021','{}')$sql$, '23502', null, 'resource ID required');

select throws_ok($sql$insert into seul.admin_audit_events(origin,actor_member_id,action,resource_type,resource_id,request_id,changes) values ('member','ea000000-0000-4000-8000-000000000011','valid','admin_member','ea000000-0000-4000-8000-000000000011',null,'{}')$sql$, '23502', null, 'correlation required');

select throws_ok($sql$update seul.admin_audit_events set action='edited'$sql$, '55000', null, 'append-only denies update');

select throws_ok($sql$delete from seul.admin_audit_events$sql$, '55000', null, 'append-only denies delete');

select throws_ok($sql$truncate seul.admin_audit_events$sql$, '55000', null, 'append-only denies truncate');

select lives_ok($sql$update seul.admin_members set status='inactive',deactivated_at=now() where id='ea000000-0000-4000-8000-000000000011'$sql$, 'actor can be deactivated without losing audit');

select is((select count(*) from seul.admin_audit_events where actor_member_id='ea000000-0000-4000-8000-000000000011'), 1::bigint, 'audit retains deactivated actor');

select throws_ok($sql$delete from seul.admin_members where id='ea000000-0000-4000-8000-000000000011'$sql$, '23503', null, 'audit actor cannot be deleted');

select * from finish();
rollback;
