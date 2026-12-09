begin;

create table seul.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  active boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (archived_at is null or not active)
);

alter table seul.promotions enable row level security;

create table seul.promotion_versions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references seul.promotions(id) on delete restrict,
  version integer not null check (version > 0),
  type text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  percentage_bps integer,
  fixed_discount_minor bigint,
  pack_price_minor bigint,
  stackable boolean not null default false,
  minimum_quantity integer check (minimum_quantity > 0),
  priority integer check (priority >= 0),
  max_uses integer check (max_uses > 0),
  max_uses_per_customer integer check (max_uses_per_customer > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (promotion_id, version),
  unique (id, type),
  constraint promotion_versions_valid_period check (ends_at is null or ends_at > starts_at),
  constraint promotion_versions_parameters_by_type check (
    case type
      when 'percentage' then percentage_bps is not null and percentage_bps between 1 and 10000
        and fixed_discount_minor is null and pack_price_minor is null
      when 'fixed_discount' then percentage_bps is null and fixed_discount_minor is not null
        and fixed_discount_minor >= 0 and pack_price_minor is null
      when 'fixed_pack_price' then percentage_bps is null and fixed_discount_minor is null
        and pack_price_minor is not null and pack_price_minor >= 0 and minimum_quantity is null
      else false
    end
  )
);

alter table seul.promotion_versions enable row level security;

create table seul.promotion_pack_components (
  promotion_version_id uuid not null,
  promotion_type text not null default 'fixed_pack_price' check (promotion_type = 'fixed_pack_price'),
  product_id uuid not null references seul.products(id) on delete restrict,
  required_quantity integer not null check (required_quantity > 0),
  primary key (promotion_version_id, product_id),
  foreign key (promotion_version_id, promotion_type)
    references seul.promotion_versions(id, type) on delete restrict
);

alter table seul.promotion_pack_components enable row level security;

create index promotion_pack_components_product_idx on seul.promotion_pack_components (product_id, promotion_version_id);

create trigger touch_updated_at before update on seul.promotions
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.promotion_versions
for each row execute function seul.set_updated_at();

revoke all on all tables in schema seul from public, anon, authenticated, service_role;
commit;
