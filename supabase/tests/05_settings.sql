begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(7);

select is((select count(*)::integer from seul.store_settings), 1, 'seed singleton exists');

select throws_ok($sql$insert into seul.store_settings default values$sql$, '23505', null, 'duplicate singleton');

select throws_ok($sql$insert into seul.store_settings(id) values (2)$sql$, '23514', null, 'invalid singleton key');

select throws_ok($sql$update seul.store_settings set low_stock_threshold=-1$sql$, '23514', null, 'negative threshold');

select throws_ok($sql$update seul.store_settings set reservation_ttl_minutes=0$sql$, '23514', null, 'nonpositive TTL');

delete from seul.store_settings;
insert into seul.store_settings default values;

select is((select reservation_ttl_minutes from seul.store_settings), 30, 'TTL database default is 30 minutes');

select lives_ok($sql$update seul.store_settings set low_stock_threshold=4,reservation_ttl_minutes=45$sql$, 'valid configurable threshold and TTL');

select * from finish();
rollback;
