begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(13);

select is((select available from seul.inventory where variant_id='40000000-0000-4000-8000-000000000001'), 2, 'generated availability');

select throws_ok($sql$insert into seul.inventory(variant_id) values('40000000-0000-4000-8000-000000000001')$sql$, '23505', null, 'one balance per variant');

select throws_ok($sql$update seul.inventory set on_hand=-1 where variant_id='40000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'negative physical');

select throws_ok($sql$update seul.inventory set reserved=-1 where variant_id='40000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'negative reserve');

select throws_ok($sql$update seul.inventory set reserved=3 where variant_id='40000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reserve exceeds physical');

select throws_ok($sql$update seul.inventory set reserved=1 where variant_id='40000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reservation disabled');

select throws_ok($sql$insert into seul.inventory_movements(variant_id,effect_id,type,on_hand_delta,reason) select variant_id,effect_id,type,on_hand_delta,reason from seul.inventory_movements where variant_id='40000000-0000-4000-8000-000000000001'$sql$, '23505', null, 'unique effect per variant');

select lives_ok($sql$insert into seul.inventory_movements(variant_id,effect_id,type,on_hand_delta,reason) values('40000000-0000-4000-8000-000000000001',gen_random_uuid(),'adjustment',-1,'test')$sql$, 'valid negative adjustment');

select throws_ok($sql$insert into seul.inventory_movements(variant_id,effect_id,type,on_hand_delta,reason) values('40000000-0000-4000-8000-000000000001',gen_random_uuid(),'receipt',-1,'test')$sql$, '23514', null, 'receipt cannot be negative');

select throws_ok($sql$insert into seul.inventory_movements(variant_id,effect_id,type,on_hand_delta,reserved_delta,reason) values('40000000-0000-4000-8000-000000000001',gen_random_uuid(),'reservation',0,1,'test')$sql$, '23514', null, 'operational reserves disabled');

select throws_ok($sql$update seul.inventory_movements set reason=reason$sql$, '55000', null, 'append-only rejects update');

select throws_ok($sql$delete from seul.inventory_movements$sql$, '55000', null, 'append-only rejects delete');

select throws_ok($sql$truncate seul.inventory_movements$sql$, '55000', null, 'append-only rejects truncate');

select * from finish();
rollback;
