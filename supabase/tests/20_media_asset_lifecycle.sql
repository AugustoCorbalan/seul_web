begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;

insert into seul.admin_members(id, invitation_email, invited_at, role)
values ('aabb0000-0000-4000-8000-000000000001', 'media-test@example.test', now(), 'admin');

create function pg_temp.media_fixture(suffix text, request_id uuid default gen_random_uuid())
returns uuid language sql as $$
  insert into seul.media_assets(provider, provider_account, lifecycle_state, original_public_id,
    issued_by, issuance_key, signing_protocol, signing_key_ref, signing_algorithm, signing_preset,
    signature_issued_at, signature_expires_at, intent_expires_at,
    reconcile_phase, reconcile_next_at, reconcile_attempts)
  values ('cloudinary', 'seul-test', 'awaiting_upload', 'seul/original/' || lpad(suffix, 32, '0'),
    'aabb0000-0000-4000-8000-000000000001', request_id, 1, 'test-key-a', 'sha256', 'test-preset-v1',
    '2026-01-01 00:00:00+00', '2026-01-01 01:00:00+00', '2026-01-01 00:30:00+00',
    'first', '2026-01-01 02:00:00+00', 0)
  returning id;
$$;

create temp table test_media (name text primary key, id uuid not null);
insert into test_media values
  ('main', pg_temp.media_fixture('1', 'aabb0000-0000-4000-8000-000000000002')),
  ('second', pg_temp.media_fixture('2')),
  ('rejected', pg_temp.media_fixture('3'));

select plan(55);

select ok((select count(*) = 6 from seul.media_assets where provider='repo-demo'), 'The six catalog fixtures retain their provider');

select throws_ok($sql$insert into seul.media_assets(bucket, object_path, width, height, signing_key_ref) values ('demo','test',1,1,'unexpected')$sql$, '23514', null, 'Demo cannot carry Cloudinary state');

select throws_ok($sql$insert into seul.media_assets(provider,bucket,object_path,width,height) values ('other','demo','test',1,1)$sql$, '23514', null, 'Unknown provider');

select throws_ok($sql$insert into seul.media_assets(provider) values ('cloudinary')$sql$, '23514', null, 'Cloudinary requires an issuance snapshot');

select throws_ok($sql$select pg_temp.media_fixture('1')$sql$, '23505', null, 'Original Public ID uniqueness');

select throws_ok($sql$select pg_temp.media_fixture('9','aabb0000-0000-4000-8000-000000000002')$sql$, '23505', null, 'Effective idempotency key uniqueness');

select throws_ok($sql$update seul.media_assets set lifecycle_state='wrong' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Invalid lifecycle');

select throws_ok($sql$update seul.media_assets set signing_preset='new-version' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Preserve the signing snapshot');

select throws_ok($sql$update seul.media_assets set commercial_public_id='seul/original/00000000000000000000000000000001' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Disjoint Public ID namespaces');

select throws_ok($sql$update seul.media_assets set original_bytes=5 where id=(select id from test_media where name='main')$sql$, '23514', null, 'Partial metadata is rejected');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=10000001, width=5000, height=5000, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'One byte over the limit');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=0, width=1, height=1, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Zero bytes cannot be verified');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=10000000, width=5001, height=5000, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Over 25 million pixels');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=1, width=0, height=1, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Positive original dimensions');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=1, width=2147483647, height=2147483647, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Pixel count uses wide arithmetic');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='gif', original_bytes=1, width=1, height=1, mime_type='image/gif', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'GIF cannot be verified');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=1, width=1, height=1, mime_type='image/png', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, '23514', null, 'MIME must match verified format');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=10000000, width=5000, height=5000, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified', published_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Unpublished row cannot have a publication timestamp');

select lives_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=10000000, width=5000, height=5000, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='main')$sql$, 'Inclusive limits allow 10 million bytes and 25 million pixels');

select throws_ok($sql$update seul.media_assets set original_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', original_version=1, original_format='jpg', original_bytes=10000000, width=5000, height=5000, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='second')$sql$, '23505', null, 'Original Asset ID uniqueness');

select lives_ok($sql$update seul.media_assets set original_asset_id='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', original_version=1, original_format='jpg', original_bytes=1, width=1, height=1, mime_type='image/jpeg', original_verified_at='2026-01-01 00:00:00+00', lifecycle_state='verified' where id=(select id from test_media where name='second')$sql$, 'Verify a second original');

select throws_ok($sql$update seul.media_assets set commercial_public_id='seul/commercial/00000000000000000000000000000001', commercial_asset_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', commercial_version=2, commercial_format='webp', commercial_bytes=1000, commercial_width=1600, commercial_height=1200, commercial_verified_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='second')$sql$, '23505', null, 'Original Asset ID cannot be used in the commercial slot');

select throws_ok($sql$update seul.media_assets set commercial_public_id='seul/commercial/00000000000000000000000000000001', commercial_asset_id='dddddddddddddddddddddddddddddddd', commercial_version=2, commercial_format='webp', commercial_bytes=1000, commercial_width=1601, commercial_height=1200, commercial_verified_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Commercial base respects the size bound');

select throws_ok($sql$update seul.media_assets set lifecycle_state='published', published_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Publishing requires a verified copy');

select lives_ok($sql$update seul.media_assets set commercial_public_id='seul/commercial/00000000000000000000000000000001', commercial_asset_id='dddddddddddddddddddddddddddddddd', commercial_version=2, commercial_format='webp', commercial_bytes=1000, commercial_width=1600, commercial_height=1200, commercial_verified_at='2026-01-01 00:00:00+00', lifecycle_state='published', published_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, 'Publish with a separately verified copy');

select throws_ok($sql$update seul.media_assets set commercial_public_id='seul/commercial/00000000000000000000000000000001', commercial_asset_id='eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', commercial_version=2, commercial_format='webp', commercial_bytes=1000, commercial_width=1600, commercial_height=1200, commercial_verified_at='2026-01-01 00:00:00+00', lifecycle_state='publish_pending', publish_reconcile_next_at=now() where id=(select id from test_media where name='second')$sql$, '23505', null, 'Commercial Public ID uniqueness');

select throws_ok($sql$update seul.media_assets set commercial_public_id='seul/commercial/00000000000000000000000000000002', commercial_asset_id='dddddddddddddddddddddddddddddddd', commercial_version=2, commercial_format='webp', commercial_bytes=1000, commercial_width=1600, commercial_height=1200, commercial_verified_at='2026-01-01 00:00:00+00', lifecycle_state='publish_pending', publish_reconcile_next_at=now() where id=(select id from test_media where name='second')$sql$, '23505', null, 'Commercial Asset ID uniqueness');

select throws_ok($sql$select pg_temp.media_fixture('1')$sql$, '23505', null, 'Public IDs remain registered after publication');

select throws_ok($sql$update seul.media_assets set reconcile_phase='complete', reconcile_next_at=null where id=(select id from test_media where name='main')$sql$, '23514', null, 'Cannot discard unresolved obligations');

select throws_ok($sql$update seul.media_assets set reconcile_next_at='2026-01-01 01:59:59+00' where id=(select id from test_media where name='main')$sql$, '23514', null, 'First sweep cannot be due early');

select throws_ok($sql$update seul.media_assets set reconcile_execution_token=gen_random_uuid() where id=(select id from test_media where name='main')$sql$, '23514', null, 'Lease timestamp and token must coexist');

select throws_ok($sql$update seul.media_assets set reconcile_execution_token=gen_random_uuid(), reconcile_lease_until='2026-01-01 02:00:00+00' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Lease must outlast the next dispatch time');

select lives_ok($sql$update seul.media_assets set reconcile_execution_token=gen_random_uuid(), reconcile_lease_until='2026-01-01 02:15:00+00', reconcile_attempts=1 where id=(select id from test_media where name='main')$sql$, 'A pending phase can record a lease and attempt');

select lives_ok($sql$update seul.media_assets set reconcile_execution_token=null, reconcile_lease_until=null, reconcile_next_at='2026-01-01 02:30:00+00' where id=(select id from test_media where name='main')$sql$, 'A failed attempt can schedule a retry');

select lives_ok($sql$update seul.media_assets set reconcile_phase='final', reconcile_first_completed_at='2026-01-01 02:00:00+00', reconcile_next_at='2026-01-02 00:00:00+00' where id=(select id from test_media where name='main')$sql$, 'A published asset advances reconciliation independently');

select throws_ok($sql$update seul.media_assets set reconcile_final_completed_at='2026-01-01 23:59:59+00',reconcile_phase='complete',reconcile_next_at=null where id=(select id from test_media where name='main')$sql$, '23514', null, 'Final confirmation cannot precede 24 hours');

select lives_ok($sql$update seul.media_assets set reconcile_final_completed_at='2026-01-02 00:00:00+00',reconcile_phase='complete',reconcile_next_at=null where id=(select id from test_media where name='main')$sql$, 'Finish the second phase after 24 hours');

select lives_ok($sql$update seul.media_assets set lifecycle_state='rejected' where id=(select id from test_media where name='rejected')$sql$, 'Reject a pending upload');

select ok((select reconcile_phase='first' from seul.media_assets where id=(select id from test_media where name='rejected')), 'A rejected asset keeps its first obligation');

select throws_ok($sql$insert into seul.size_guides(name,media_asset_id,alt) values ('Test',(select id from test_media where name='rejected'),'test')$sql$, '23503', null, 'Rejected assets cannot be linked to size guides');

select lives_ok($sql$insert into seul.size_guides(id,name,media_asset_id,alt) values ('aabb0000-0000-4000-8000-000000000003','Test',(select id from test_media where name='main'),'test')$sql$, 'Verified assets can be linked to guides');

select throws_ok($sql$update seul.media_assets set lifecycle_state='delete_pending',delete_requested_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, '23503', null, 'References prevent logical deletion');

select lives_ok($sql$delete from seul.size_guides where id='aabb0000-0000-4000-8000-000000000003'$sql$, 'Release the guide reference');

select lives_ok($sql$update seul.media_assets set lifecycle_state='delete_pending', delete_requested_at='2026-01-01 00:00:00+00', original_absent_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, 'Deletion tracks each identity independently');

select throws_ok($sql$update seul.media_assets set lifecycle_state='deleted',deleted_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, '23514', null, 'Deletion cannot complete before verifying both absences');

select lives_ok($sql$update seul.media_assets set lifecycle_state='deleted', commercial_absent_at='2026-01-01 00:00:00+00', deleted_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='main')$sql$, 'Complete deletion with tombstone');

select throws_ok($sql$delete from seul.media_assets where id=(select id from test_media where name='main')$sql$, '23514', null, 'Physical row deletion cannot lose the identities');

select throws_ok($sql$update seul.media_assets set commercial_public_id=null where id=(select id from test_media where name='main')$sql$, '23514', null, 'Retain the commercial identifier');

select throws_ok($sql$update seul.media_assets set lifecycle_state='published',delete_requested_at=null,original_absent_at=null,commercial_absent_at=null,deleted_at=null where id=(select id from test_media where name='main')$sql$, '23514', null, 'A tombstone cannot be reactivated');

select lives_ok($sql$update seul.media_assets set lifecycle_state='deleted',delete_requested_at='2026-01-01 00:00:00+00',original_absent_at='2026-01-01 00:00:00+00',deleted_at='2026-01-01 00:00:00+00' where id=(select id from test_media where name='rejected')$sql$, 'Deleted abandoned asset retains its row');

select ok((select reconcile_phase='first' from seul.media_assets where id=(select id from test_media where name='rejected')), 'Physical absence does not resolve reconciliation');

select ok((select relrowsecurity from pg_class where oid='seul.media_assets'::regclass), 'RLS remains enabled');

select ok(not exists(select from unnest(array['anon','authenticated','service_role','seul_admin_edge']) role where has_table_privilege(role,'seul.media_assets','select,insert,update,delete') or has_any_column_privilege(role,'seul.media_assets','select') or has_function_privilege(role,'seul.guard_media_asset_identity()','execute') or has_function_privilege(role,'seul.guard_media_asset_attachment()','execute')), 'Client and backend connection roles have no direct media capability');

select ok(not has_column_privilege('seul_catalog_reader','seul.media_assets','original_public_id','select') and not has_column_privilege('seul_catalog_reader','seul.media_assets','commercial_public_id','select'), 'Catalog reader receives no Cloudinary identities');

set local role seul_catalog_reader;
select count(id) as visible_assets from seul.media_assets \gset
reset role;
select is(:visible_assets::bigint, 6::bigint, 'Catalog reader RLS admits only the existing demo rows');

select * from finish();
rollback;
