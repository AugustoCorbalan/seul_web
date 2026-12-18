begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(44);

select has_schema('seul');

select results_eq(
  $$select convert_to(tablename::text, 'UTF8') from pg_tables
    where schemaname = 'seul' order by convert_to(tablename::text, 'UTF8')$$,
  $$select convert_to(name, 'UTF8') from unnest(array[
    'admin_audit_events', 'admin_members', 'categories', 'collections', 'inventory', 'inventory_movements', 'media_assets',
    'product_collections', 'product_colors', 'product_images', 'products',
    'promotion_pack_components', 'promotion_versions', 'promotions',
    'size_guide_measurements', 'size_guides', 'store_settings', 'variants'
  ]) as expected(name)$$,
  'exact list of domain tables'
);

select has_pk('seul', 'categories', 'categories has a primary key');

select has_pk('seul', 'collections', 'collections has a primary key');

select has_pk('seul', 'inventory', 'inventory has a primary key');

select has_pk('seul', 'inventory_movements', 'inventory_movements has a primary key');

select has_pk('seul', 'media_assets', 'media_assets has a primary key');

select has_pk('seul', 'product_collections', 'product_collections has a primary key');

select has_pk('seul', 'product_colors', 'product_colors has a primary key');

select has_pk('seul', 'product_images', 'product_images has a primary key');

select has_pk('seul', 'products', 'products has a primary key');

select has_pk('seul', 'promotion_pack_components', 'promotion_pack_components has a primary key');

select has_pk('seul', 'promotion_versions', 'promotion_versions has a primary key');

select has_pk('seul', 'promotions', 'promotions has a primary key');

select has_pk('seul', 'size_guide_measurements', 'size_guide_measurements has a primary key');

select has_pk('seul', 'size_guides', 'size_guides has a primary key');

select has_pk('seul', 'store_settings', 'store_settings has a primary key');

select has_pk('seul', 'variants', 'variants has a primary key');

select fk_ok('seul', 'variants', array['product_id', 'color_id'], 'seul', 'product_colors', array['product_id', 'id']);

select fk_ok('seul', 'product_images', array['product_id', 'variant_id'], 'seul', 'variants', array['product_id', 'id']);

select fk_ok('seul', 'promotion_pack_components', array['promotion_version_id', 'promotion_type'], 'seul', 'promotion_versions', array['id', 'type']);

select fk_ok('seul', 'size_guides', array['media_asset_id'], 'seul', 'media_assets', array['id']);

select fk_ok('seul', 'size_guide_measurements', array['size_guide_id'], 'seul', 'size_guides', array['id']);

select fk_ok('seul', 'products', array['category_id'], 'seul', 'categories', array['id']);

select fk_ok('seul', 'products', array['size_guide_id'], 'seul', 'size_guides', array['id']);

select fk_ok('seul', 'product_collections', array['product_id'], 'seul', 'products', array['id']);

select fk_ok('seul', 'product_collections', array['collection_id'], 'seul', 'collections', array['id']);

select fk_ok('seul', 'product_colors', array['product_id'], 'seul', 'products', array['id']);

select fk_ok('seul', 'variants', array['product_id'], 'seul', 'products', array['id']);

select fk_ok('seul', 'product_images', array['product_id'], 'seul', 'products', array['id']);

select fk_ok('seul', 'product_images', array['media_asset_id'], 'seul', 'media_assets', array['id']);

select fk_ok('seul', 'product_images', array['product_id', 'color_id'], 'seul', 'product_colors', array['product_id', 'id']);

select fk_ok('seul', 'inventory', array['variant_id'], 'seul', 'variants', array['id']);

select fk_ok('seul', 'inventory_movements', array['variant_id'], 'seul', 'variants', array['id']);

select fk_ok('seul', 'promotion_versions', array['promotion_id'], 'seul', 'promotions', array['id']);

select fk_ok('seul', 'promotion_pack_components', array['product_id'], 'seul', 'products', array['id']);


select has_view('seul', 'variant_effective_prices', 'private effective prices view exists');

select has_function('seul', 'set_updated_at', array[]::name[]);

select has_function('seul', 'reject_inventory_history_mutation', array[]::name[]);

select has_trigger('seul', 'products', 'touch_updated_at', 'products timestamp trigger exists');

select has_trigger('seul', 'inventory_movements', 'inventory_movements_append_only', 'history trigger exists');

select ok(exists (select 1 from pg_index where indexrelid = 'seul.product_images_primary_scope_idx'::regclass
    and indisunique and indnullsnotdistinct and indpred is not null and indisvalid), 'image primary index is unique, partial and null-aware');

select ok(not exists (select 1 from pg_class where relnamespace = 'seul'::regnamespace and relkind = 'r' and not relrowsecurity), 'every domain table enables RLS');

select ok(exists (select 1 from pg_attribute where attrelid = 'seul.inventory'::regclass and attname = 'available' and attgenerated = 's'), 'inventory availability is stored and generated');

select * from finish();
rollback;
