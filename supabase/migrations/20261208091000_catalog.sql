begin;

create table seul.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  slug text collate "C" not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table seul.categories enable row level security;

create table seul.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  slug text collate "C" not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table seul.collections enable row level security;

create table seul.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (btrim(bucket) <> ''),
  object_path text not null check (btrim(object_path) <> ''),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  mime_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket, object_path)
);

alter table seul.media_assets enable row level security;

create table seul.size_guides (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  media_asset_id uuid not null references seul.media_assets(id) on delete restrict,
  alt text not null check (btrim(alt) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table seul.size_guides enable row level security;

create table seul.size_guide_measurements (
  size_guide_id uuid not null references seul.size_guides(id) on delete restrict,
  size text collate "C" not null check (size ~ '^[A-Z0-9]+([ ./-][A-Z0-9]+)*$'),
  measurement text not null check (btrim(measurement) <> '' and measurement = btrim(measurement)),
  unit text not null check (unit ~ '^[a-z]+$'),
  value numeric(12,4) not null check (value > 0 and value < 'Infinity'::numeric),
  size_sort_order integer not null check (size_sort_order >= 0),
  sort_order integer not null default 0 check (sort_order >= 0),
  primary key (size_guide_id, size, measurement)
);

alter table seul.size_guide_measurements enable row level security;

create table seul.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references seul.categories(id) on delete restrict,
  size_guide_id uuid references seul.size_guides(id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  slug text collate "C" not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') unique,
  description text not null,
  details text,
  price_minor bigint not null check (price_minor >= 0),
  compare_price_minor bigint check (compare_price_minor >= 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  featured boolean not null default false,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_publication_fields check (
    status <> 'published' or (category_id is not null and published_at is not null)
  ),
  constraint products_archive_date check ((status = 'archived') = (archived_at is not null))
);

alter table seul.products enable row level security;

create table seul.product_collections (
  product_id uuid not null references seul.products(id) on delete restrict,
  collection_id uuid not null references seul.collections(id) on delete restrict,
  sort_order integer check (sort_order >= 0),
  primary key (product_id, collection_id)
);

alter table seul.product_collections enable row level security;

create table seul.product_colors (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references seul.products(id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  slug text collate "C" not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  hex text check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, slug),
  unique (product_id, id)
);

alter table seul.product_colors enable row level security;

create table seul.variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references seul.products(id) on delete restrict,
  color_id uuid not null,
  size text collate "C" not null check (size ~ '^[A-Z0-9]+([ ./-][A-Z0-9]+)*$'),
  size_sort_order integer not null check (size_sort_order >= 0),
  sku text collate "C" not null unique check (
    sku <> '' and sku = upper(sku collate "default") and sku !~ '^[[:space:]]|[[:space:]]$'
  ),
  active boolean not null default true,
  price_override_minor bigint check (price_override_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, color_id, size),
  unique (product_id, id),
  foreign key (product_id, color_id) references seul.product_colors(product_id, id) on delete restrict
);

alter table seul.variants enable row level security;

create table seul.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references seul.products(id) on delete restrict,
  media_asset_id uuid not null references seul.media_assets(id) on delete restrict,
  color_id uuid,
  variant_id uuid,
  alt text not null,
  label text,
  caption text,
  sort_order integer not null default 0 check (sort_order >= 0),
  role text not null default 'gallery' check (role in ('gallery', 'primary', 'reference')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_images_one_scope check (num_nonnulls(color_id, variant_id) <= 1),
  foreign key (product_id, color_id) references seul.product_colors(product_id, id) on delete restrict,
  foreign key (product_id, variant_id) references seul.variants(product_id, id) on delete restrict,
  unique nulls not distinct (product_id, color_id, variant_id, media_asset_id)
);

alter table seul.product_images enable row level security;

create view seul.variant_effective_prices with (security_invoker = true) as
select v.id as variant_id, v.product_id,
  coalesce(v.price_override_minor, p.price_minor) as price_minor
from seul.variants v
join seul.products p on p.id = v.product_id;

create index size_guides_media_idx on seul.size_guides (media_asset_id);
create index size_guide_measurements_display_idx on seul.size_guide_measurements
  (size_guide_id, size_sort_order, size, sort_order);
create index products_category_status_idx on seul.products (category_id, status);
create index products_size_guide_idx on seul.products (size_guide_id);
create index products_published_cursor_idx on seul.products (published_at desc, id desc)
  where status = 'published';
create index product_collections_inverse_idx on seul.product_collections (collection_id, sort_order, product_id);
create index product_colors_display_idx on seul.product_colors (product_id, sort_order, id);
create index variants_color_display_idx on seul.variants (product_id, color_id, size_sort_order, id);
create index product_images_asset_idx on seul.product_images (media_asset_id);
create index product_images_variant_idx on seul.product_images (product_id, variant_id) where variant_id is not null;
create index product_images_display_idx on seul.product_images (product_id, color_id, variant_id, sort_order, id);
create unique index product_images_primary_scope_idx on seul.product_images
  (product_id, color_id, variant_id) nulls not distinct where role = 'primary';

create trigger touch_updated_at before update on seul.categories
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.collections
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.media_assets
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.size_guides
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.products
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.product_colors
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.variants
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.product_images
for each row execute function seul.set_updated_at();

revoke all on all tables in schema seul from public, anon, authenticated, service_role;
commit;
