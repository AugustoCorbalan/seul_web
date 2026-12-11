begin;

alter table seul.store_settings add column public_low_stock_threshold integer not null default 3
  check (public_low_stock_threshold >= 0);

-- This no-login role owns only the four bounded public entry points.
do $$
begin
  if not exists (select 1 from pg_roles where rolname='seul_catalog_reader') then
    create role seul_catalog_reader nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  end if;
  if exists (select 1 from pg_roles where rolname='seul_catalog_reader'
      and (rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit))
    or exists (select 1 from pg_auth_members where member='seul_catalog_reader'::regrole
      or (roleid='seul_catalog_reader'::regrole and member<>'postgres'::regrole)) then
    raise exception 'unexpected catalog reader privileges';
  end if;
end;
$$;
grant seul_catalog_reader to postgres with inherit false, set true;
set local role seul_catalog_reader;
alter default privileges revoke execute on functions from public, anon, authenticated, service_role;
reset role;
grant usage on schema seul,api to seul_catalog_reader;
grant select (id,category_id,size_guide_id,name,slug,description,details,price_minor,compare_price_minor,status,featured,published_at) on seul.products to seul_catalog_reader;
create policy catalog_reader_select on seul.products for select to seul_catalog_reader using (true);
grant select (id,name,slug,active) on seul.categories to seul_catalog_reader;
create policy catalog_reader_select on seul.categories for select to seul_catalog_reader using (true);
grant select (id,name,slug,active) on seul.collections to seul_catalog_reader;
create policy catalog_reader_select on seul.collections for select to seul_catalog_reader using (true);
grant select (product_id,collection_id,sort_order) on seul.product_collections to seul_catalog_reader;
create policy catalog_reader_select on seul.product_collections for select to seul_catalog_reader using (true);
grant select (id,product_id,name,slug,hex,sort_order) on seul.product_colors to seul_catalog_reader;
create policy catalog_reader_select on seul.product_colors for select to seul_catalog_reader using (true);
grant select (id,product_id,color_id,size,size_sort_order,active,price_override_minor) on seul.variants to seul_catalog_reader;
create policy catalog_reader_select on seul.variants for select to seul_catalog_reader using (true);
grant select (variant_id,available) on seul.inventory to seul_catalog_reader;
create policy catalog_reader_select on seul.inventory for select to seul_catalog_reader using (true);
grant select (id,public_low_stock_threshold) on seul.store_settings to seul_catalog_reader;
create policy catalog_reader_select on seul.store_settings for select to seul_catalog_reader using (true);
grant select (id,product_id,media_asset_id,color_id,variant_id,alt,label,caption,sort_order,role) on seul.product_images to seul_catalog_reader;
create policy catalog_reader_select on seul.product_images for select to seul_catalog_reader using (true);
grant select (id,bucket,object_path,width,height) on seul.media_assets to seul_catalog_reader;
create policy catalog_reader_select on seul.media_assets for select to seul_catalog_reader using (true);
grant select (id,name,media_asset_id,alt) on seul.size_guides to seul_catalog_reader;
create policy catalog_reader_select on seul.size_guides for select to seul_catalog_reader using (true);
grant select (size_guide_id,size,measurement,unit,value,size_sort_order,sort_order) on seul.size_guide_measurements to seul_catalog_reader;
create policy catalog_reader_select on seul.size_guide_measurements for select to seul_catalog_reader using (true);
grant select on seul.variant_effective_prices to seul_catalog_reader;

create view seul.catalog_visible_products with (security_invoker=true) as
select p.id,p.slug,p.name,p.description,p.details,p.price_minor,p.compare_price_minor,
       p.featured,p.published_at,p.category_id,p.size_guide_id,c.slug as category_slug,c.name as category_name
from seul.products p join seul.categories c on c.id=p.category_id
where p.status='published' and p.published_at<=statement_timestamp() and c.active
  and exists (select 1 from seul.variants v where v.product_id=p.id and v.active);
grant select on seul.catalog_visible_products to seul_catalog_reader;

-- Temporary exact allowlist. Reference is a repository asset key, not a storage URL.
create view seul.catalog_demo_media with (security_invoker=true) as
select m.id,m.width,m.height,a.reference,a.is_guide
from seul.media_assets m join (values
    ('20000000-0000-4000-8000-000000000001'::uuid, 'assets/products/essential-blanco.webp', 'demo:essential-blanco', false),
    ('20000000-0000-4000-8000-000000000002'::uuid, 'assets/products/essential-gris-melange.webp', 'demo:essential-gris-melange', false),
    ('20000000-0000-4000-8000-000000000003'::uuid, 'assets/products/essential-azul-marino.webp', 'demo:essential-azul-marino', false),
    ('20000000-0000-4000-8000-000000000004'::uuid, 'assets/products/essential-negro.webp', 'demo:essential-negro', false),
    ('20000000-0000-4000-8000-000000000005'::uuid, 'assets/products/detalle-dtf.webp', 'demo:detalle-dtf', false),
    ('20000000-0000-4000-8000-000000000006'::uuid, 'assets/references/tabla-talles.webp', 'demo:tabla-talles', true)
) a(id,object_path,reference,is_guide) on m.id=a.id and m.bucket='repo-demo' and m.object_path=a.object_path;
grant select on seul.catalog_demo_media to seul_catalog_reader;

create view seul.catalog_photos with (security_invoker=true) as
select i.id,i.product_id,i.color_id,i.variant_id,i.sort_order,i.role,
       jsonb_build_object('reference',m.reference,'width',m.width,'height',m.height,
         'alt',i.alt,'label',i.label,'caption',i.caption,'role',i.role,'sortOrder',i.sort_order,
         'colorSlug',co.slug,'variantId',i.variant_id) as photo
from seul.product_images i
join seul.catalog_demo_media m on m.id=i.media_asset_id and not m.is_guide
left join seul.product_colors co on co.id=i.color_id
where (i.color_id is null or exists (
    select 1 from seul.variants v where v.product_id=i.product_id and v.color_id=i.color_id and v.active))
  and (i.variant_id is null or exists (
    select 1 from seul.variants v where v.id=i.variant_id and v.product_id=i.product_id and v.active));
grant select on seul.catalog_photos to seul_catalog_reader;

create function seul.catalog_validate_page(page integer,page_size integer)
returns void language plpgsql immutable security invoker set search_path=pg_catalog as $$
begin
  if page is null or page not between 1 and 1000 or page_size is null or page_size not between 1 and 50 then
    raise exception 'Invalid catalog pagination' using errcode='22023';
  end if;
end;
$$;
grant execute on function seul.catalog_validate_page(integer,integer) to seul_catalog_reader;

create function seul.catalog_search_key(value text)
returns text language sql immutable strict security invoker set search_path=pg_catalog as $$
  select translate(lower(normalize(value,NFD)), U&'\0300\0301\0302\0303\0308\0327','');
$$;
grant execute on function seul.catalog_search_key(text) to seul_catalog_reader;

create function api.list_products(
  page integer default 1, page_size integer default 20, q text default null,
  colors text[] default '{}', sizes text[] default '{}', category text default null,
  collection text default null, sort text default 'default'
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare terms text[];
begin
  perform seul.catalog_validate_page(page,page_size);
  if char_length(q)>100 or colors is null or sizes is null
    or cardinality(colors)>20 or cardinality(sizes)>20 or sort is null or sort not in ('default','az','za')
    or (category is not null and (char_length(category)>100 or category !~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    or (collection is not null and (char_length(collection)>100 or collection !~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    or exists (select 1 from unnest(colors) c where c is null or char_length(c)>100 or c !~ '^[a-z0-9]+(-[a-z0-9]+)*$')
    or exists (select 1 from unnest(sizes) s where s is null or char_length(s)>24 or s !~ '^[A-Z0-9]+([ ./-][A-Z0-9]+)*$') then
    raise exception 'Invalid catalog filters' using errcode='22023';
  end if;
  terms := regexp_split_to_array(seul.catalog_search_key(coalesce(q,'')), '[[:space:]]+');
  return (
    with eligible as (
      select p.id,p.slug,p.name,p.featured,p.published_at,c.id as color_id,c.slug as color_slug,
             c.name as color_name,c.hex,c.sort_order,p.category_slug,p.category_name
      from seul.catalog_visible_products p join seul.product_colors c on c.product_id=p.id
      where (category is null or p.category_slug=category)
        and (collection is null or exists (select 1 from seul.product_collections pc
          join seul.collections co on co.id=pc.collection_id
          where pc.product_id=p.id and co.active and co.slug=collection))
        and (cardinality(colors)=0 or c.slug=any(colors))
        and exists (select 1 from seul.variants v where v.product_id=p.id and v.color_id=c.id and v.active
          and (cardinality(sizes)=0 or v.size=any(sizes)))
        and not exists (select 1 from unnest(terms) t
          where t<>'' and strpos(seul.catalog_search_key(p.name||' '||c.name), t)=0)
    ), sliced as (
      select e.*, row_number() over (order by
         case when sort='az' then seul.catalog_search_key(color_name) end collate "C" asc,
         case when sort='za' then seul.catalog_search_key(color_name) end collate "C" desc,
         featured desc,published_at desc,id,sort_order,color_id) as position
      from eligible e order by position limit page_size offset ((page-1)*page_size)
    )
    select jsonb_build_object('total',(select count(*) from eligible),'page',page,'pageSize',page_size,
      'items',coalesce((select jsonb_agg(jsonb_build_object(
        'slug',s.slug,'name',s.name,'featured',s.featured,'category',jsonb_build_object('slug',s.category_slug,'name',s.category_name),
        'color',jsonb_build_object('slug',s.color_slug,'name',s.color_name,'hex',s.hex),
        'sizes',(select jsonb_agg(v.size order by v.size_sort_order,v.size)
          from (select v.size,v.size_sort_order from seul.variants v
            where v.product_id=s.id and v.color_id=s.color_id and v.active
            order by v.size_sort_order,v.size limit 50) v),
        'priceMinor',(select min(ep.price_minor) from seul.variant_effective_prices ep
          join seul.variants v on v.id=ep.variant_id where ep.product_id=s.id and v.color_id=s.color_id and v.active
            and (cardinality(sizes)=0 or v.size=any(sizes))),
        'currency','ARS',
        'image',(select ph.photo from seul.catalog_photos ph where ph.product_id=s.id and ph.variant_id is null
          and (ph.color_id=s.color_id or ph.color_id is null)
          order by (ph.color_id is not null) desc,(ph.role='primary') desc,ph.sort_order,ph.id limit 1)
      ) order by s.position) from sliced s),'[]'::jsonb))
  );
end;
$$;

create function api.get_product(slug text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
begin
  if slug is null or char_length(slug)>100 or slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Invalid product slug' using errcode='22023';
  end if;
  return (
    select jsonb_build_object('slug',p.slug,'name',p.name,'description',p.description,'details',p.details,
      'featured',p.featured,'currency','ARS','priceMinor',p.price_minor,'comparePriceMinor',p.compare_price_minor,
      'category',jsonb_build_object('slug',p.category_slug,'name',p.category_name),
      'collections',coalesce((select jsonb_agg(jsonb_build_object('slug',c.slug,'name',c.name) order by c.position,c.slug)
        from (select co.slug,co.name,pc.sort_order as position from seul.product_collections pc
              join seul.collections co on co.id=pc.collection_id
              where pc.product_id=p.id and co.active order by pc.sort_order,co.slug limit 50) c),'[]'::jsonb),
      'variants',coalesce((select jsonb_agg(v.dto order by v.color_order,v.color_slug,v.size_order,v.size,v.id)
        from (select v.id,v.size,v.size_sort_order as size_order,c.sort_order as color_order,c.slug as color_slug,
          jsonb_build_object('id',v.id,'size',v.size,'color',jsonb_build_object('slug',c.slug,'name',c.name,'hex',c.hex),
            'priceMinor',ep.price_minor,'availability',case
              when coalesce(i.available,0)=0 then 'out_of_stock'
              when i.available<=coalesce(st.public_low_stock_threshold,3) then 'low_stock' else 'available' end) as dto
          from seul.variants v join seul.product_colors c on c.id=v.color_id and c.product_id=v.product_id
          join seul.variant_effective_prices ep on ep.variant_id=v.id
          left join seul.inventory i on i.variant_id=v.id left join seul.store_settings st on st.id=1
          where v.product_id=p.id and v.active order by c.sort_order,c.slug,v.size_sort_order,v.size,v.id limit 200) v),'[]'::jsonb),
      'photos',coalesce((select jsonb_agg(ph.photo order by ph.sort_order,ph.id)
        from (select ph.id,ph.sort_order,ph.photo from seul.catalog_photos ph where ph.product_id=p.id
              order by ph.sort_order,ph.id limit 100) ph),'[]'::jsonb),
      'sizeGuide',(select jsonb_build_object('name',g.name,'image',
          jsonb_build_object('reference',m.reference,'alt',g.alt,'width',m.width,'height',m.height),
          'measurements',coalesce((select jsonb_agg(jsonb_build_object('size',gm.size,'name',gm.measurement,
            'unit',gm.unit,'value',gm.value) order by gm.size_sort_order,gm.size,gm.sort_order,gm.measurement)
          from (select gm.size,gm.measurement,gm.unit,gm.value,gm.size_sort_order,gm.sort_order
                from seul.size_guide_measurements gm where gm.size_guide_id=g.id
                order by gm.size_sort_order,gm.size,gm.sort_order,gm.measurement limit 200) gm),'[]'::jsonb))
        from seul.size_guides g join seul.catalog_demo_media m on m.id=g.media_asset_id and m.is_guide
        where g.id=p.size_guide_id))
    from seul.catalog_visible_products p where p.slug=get_product.slug
  );
end;
$$;

create function api.list_categories(page integer default 1, page_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform seul.catalog_validate_page(page,page_size);
  return (
    with eligible as (
      select t.slug,t.name from seul.categories t where t.active and exists (
        select 1 from seul.catalog_visible_products p where p.category_id=t.id
      )
    ), sliced as (
      select slug,name from eligible order by slug limit page_size offset ((page-1)*page_size)
    )
    select jsonb_build_object('items',coalesce((select jsonb_agg(
      jsonb_build_object('slug',slug,'name',name) order by slug) from sliced),'[]'::jsonb),
      'total',(select count(*) from eligible),'page',page,'pageSize',page_size)
  );
end;
$$;

create function api.list_collections(page integer default 1, page_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform seul.catalog_validate_page(page,page_size);
  return (
    with eligible as (
      select t.slug,t.name from seul.collections t where t.active and exists (
        select 1 from seul.catalog_visible_products p join seul.product_collections pc on pc.product_id=p.id where pc.collection_id=t.id
      )
    ), sliced as (
      select slug,name from eligible order by slug limit page_size offset ((page-1)*page_size)
    )
    select jsonb_build_object('items',coalesce((select jsonb_agg(
      jsonb_build_object('slug',slug,'name',name) order by slug) from sliced),'[]'::jsonb),
      'total',(select count(*) from eligible),'page',page,'pageSize',page_size)
  );
end;
$$;

revoke all on function api.list_products(integer,integer,text,text[],text[],text,text,text),
  api.get_product(text),api.list_categories(integer,integer),api.list_collections(integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function api.list_products(integer,integer,text,text[],text[],text,text,text),
  api.get_product(text),api.list_categories(integer,integer),api.list_collections(integer,integer)
  to anon,authenticated;

grant create on schema api to seul_catalog_reader;
alter function api.list_products(integer,integer,text,text[],text[],text,text,text) owner to seul_catalog_reader;
alter function api.get_product(text) owner to seul_catalog_reader;
alter function api.list_categories(integer,integer) owner to seul_catalog_reader;
alter function api.list_collections(integer,integer) owner to seul_catalog_reader;
revoke create on schema api from seul_catalog_reader;

commit;
