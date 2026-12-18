begin;

alter table seul.store_settings add column catalog_demo_media_enabled boolean not null default false;

-- PostgreSQL is the single URL builder. Only immutable, verified commercial
-- identity and fixed Cloudinary recipes cross the public API boundary.
create function seul.catalog_media_delivery(media_id uuid, guide boolean)
returns jsonb language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
  select jsonb_build_object(
    'reference',r.images->0->>'url','width',m.commercial_width,'height',m.commercial_height,
    'renditions',r.images)
  from seul.media_assets m
  cross join lateral (
    select jsonb_agg(jsonb_build_object('width',distinct_sizes.width,'url',
      'https://res.cloudinary.com/'||m.provider_account||'/image/upload/t_seul_w'||
      distinct_sizes.recipe||'/q_auto/f_auto/v'||m.commercial_version||'/'||
      m.commercial_public_id||'.'||m.commercial_format) order by distinct_sizes.width) as images
    from (
      select least(bound,m.commercial_width) as width,min(bound) as recipe
      from (values (400),(800),(1600)) sizes(bound)
      group by least(bound,m.commercial_width)
    ) distinct_sizes
  ) r
  where m.id=media_id and m.provider='cloudinary' and m.provider_account<>'seul-media-fixture'
    and m.lifecycle_state='published' and m.commercial_verified_at is not null
    and m.published_at<=statement_timestamp()
  union all
  select jsonb_build_object('reference',d.reference,'width',d.width,'height',d.height,
    'renditions','[]'::jsonb)
  from seul.catalog_demo_media d
  where d.id=media_id and d.is_guide=guide and exists (
    select 1 from seul.store_settings s where s.id=1 and s.catalog_demo_media_enabled
  );
$$;
revoke all on function seul.catalog_media_delivery(uuid,boolean)
  from public,anon,authenticated,service_role,seul_admin_edge;
grant execute on function seul.catalog_media_delivery(uuid,boolean) to seul_catalog_reader;
revoke select on seul.catalog_demo_media from seul_catalog_reader;

create or replace view seul.catalog_photos with (security_invoker=true) as
select i.id,i.product_id,i.color_id,i.variant_id,i.sort_order,i.role,
       delivery.dto || jsonb_build_object('alt',i.alt,'label',i.label,'caption',i.caption,
         'role',i.role,'sortOrder',i.sort_order,'colorSlug',co.slug,'variantId',i.variant_id) as photo
from seul.product_images i
cross join lateral (select seul.catalog_media_delivery(i.media_asset_id,false) as dto) delivery
left join seul.variants variant on variant.id=i.variant_id and variant.product_id=i.product_id and variant.active
left join seul.product_colors co on co.id=coalesce(i.color_id,variant.color_id)
where delivery.dto is not null
  and (i.color_id is null or exists (
    select 1 from seul.variants v where v.product_id=i.product_id and v.color_id=i.color_id and v.active))
  and (i.variant_id is null or variant.id is not null);

create function seul.admin_media_dto(m seul.media_assets, manager boolean)
returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  select jsonb_build_object(
    'id',m.id,'state',m.lifecycle_state,'createdAt',m.created_at,
    'delivery',seul.catalog_media_delivery(m.id,false))
  || case when manager then jsonb_build_object(
    'source',case when m.original_verified_at is not null then
      jsonb_build_object('width',m.width,'height',m.height,'format',m.original_format) end,
    'intentExpiresAt',case when m.lifecycle_state='awaiting_upload' then m.intent_expires_at end)
  else '{}'::jsonb end;
$$;

create function seul.edge_media_status(subject_id uuid,session_id uuid,aal text,expires_at bigint,media_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare viewer uuid; manager boolean; item jsonb;
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  viewer := seul.require_current_admin_session(subject_id,session_id,aal);
  select role in ('owner','admin') into manager from seul.admin_members where id=viewer;
  select seul.admin_media_dto(m,manager) into item
    from seul.media_assets m where m.id=media_id and m.provider='cloudinary';
  if not found then raise exception 'media not found' using errcode='P0002'; end if;
  perform seul.require_current_admin_session(subject_id,session_id,aal);
  perform seul.require_admin_token_expiry(expires_at);
  return item;
end;
$$;

create function seul.edge_list_media(subject_id uuid,session_id uuid,aal text,expires_at bigint,
  page integer,page_size integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare viewer uuid; manager boolean; result jsonb;
begin
  perform seul.lock_admin_lifecycle();
  perform seul.require_admin_token_expiry(expires_at);
  viewer := seul.require_current_admin_session(subject_id,session_id,aal);
  perform seul.catalog_validate_page(page,page_size);
  select role in ('owner','admin') into manager from seul.admin_members where id=viewer;
  select jsonb_build_object('page',page,'pageSize',page_size,
    'total',(select count(*) from seul.media_assets where provider='cloudinary'),
    'items',coalesce((
      select jsonb_agg(seul.admin_media_dto(m,manager) order by m.created_at desc,m.id)
      from (select a.* from seul.media_assets a where a.provider='cloudinary'
        order by a.created_at desc,a.id limit page_size offset ((page-1)*page_size)) m
    ),'[]'::jsonb)) into result;
  perform seul.require_current_admin_session(subject_id,session_id,aal);
  perform seul.require_admin_token_expiry(expires_at);
  return result;
end;
$$;

revoke all on function seul.admin_media_dto(seul.media_assets,boolean),
  seul.edge_media_status(uuid,uuid,text,bigint,uuid),seul.edge_list_media(uuid,uuid,text,bigint,integer,integer)
from public,anon,authenticated,service_role,seul_media_worker;
grant execute on function seul.edge_media_status(uuid,uuid,text,bigint,uuid),
  seul.edge_list_media(uuid,uuid,text,bigint,integer,integer) to seul_admin_edge;

grant create on schema api to seul_catalog_reader;
set local role seul_catalog_reader;
create or replace function api.get_product(slug text)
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
          delivery.dto || jsonb_build_object('alt',g.alt),
          'measurements',coalesce((select jsonb_agg(jsonb_build_object('size',gm.size,'name',gm.measurement,
            'unit',gm.unit,'value',gm.value) order by gm.size_sort_order,gm.size,gm.sort_order,gm.measurement)
          from (select gm.size,gm.measurement,gm.unit,gm.value,gm.size_sort_order,gm.sort_order
                from seul.size_guide_measurements gm where gm.size_guide_id=g.id
                order by gm.size_sort_order,gm.size,gm.sort_order,gm.measurement limit 200) gm),'[]'::jsonb))
        from seul.size_guides g cross join lateral (select seul.catalog_media_delivery(g.media_asset_id,true) as dto) delivery
        where g.id=p.size_guide_id and delivery.dto is not null))
    from seul.catalog_visible_products p where p.slug=get_product.slug
  );
end;
$$;

reset role;
revoke create on schema api from seul_catalog_reader;

commit;
