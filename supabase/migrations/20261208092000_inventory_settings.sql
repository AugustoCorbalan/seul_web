begin;

create table seul.inventory (
  variant_id uuid primary key references seul.variants(id) on delete restrict,
  on_hand integer not null default 0 check (on_hand >= 0),
  reserved integer not null default 0 check (reserved >= 0 and reserved <= on_hand),
  available integer generated always as (on_hand - reserved) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_reservations_deferred check (reserved = 0)
);

alter table seul.inventory enable row level security;

create table seul.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references seul.variants(id) on delete restrict,
  effect_id uuid not null,
  type text not null,
  on_hand_delta integer not null,
  reserved_delta integer not null default 0,
  reason text not null check (btrim(reason) <> ''),
  actor_context text,
  occurred_at timestamptz not null default now(),
  unique (effect_id, variant_id),
  constraint inventory_movements_delta_by_type check (
    case type
      when 'receipt' then on_hand_delta > 0 and reserved_delta = 0
      when 'adjustment' then on_hand_delta <> 0 and reserved_delta = 0
      when 'restock' then on_hand_delta > 0 and reserved_delta = 0
      when 'reservation' then on_hand_delta = 0 and reserved_delta > 0
      when 'consumption' then on_hand_delta < 0 and on_hand_delta = reserved_delta
      when 'release' then on_hand_delta = 0 and reserved_delta < 0
      when 'expiration' then on_hand_delta = 0 and reserved_delta < 0
      else false
    end
  ),
  constraint inventory_movements_reservations_deferred check (reserved_delta = 0)
);

alter table seul.inventory_movements enable row level security;

create table seul.store_settings (
  id smallint primary key default 1 check (id = 1),
  contact_email text,
  low_stock_threshold integer not null default 0 check (low_stock_threshold >= 0),
  reservation_ttl_minutes integer not null default 30 check (reservation_ttl_minutes > 0),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table seul.store_settings enable row level security;

create index inventory_movements_variant_history_idx on seul.inventory_movements
  (variant_id, occurred_at desc, id desc);

create function seul.reject_inventory_history_mutation() returns trigger
language plpgsql security invoker
set search_path = pg_catalog
as $$
begin
  raise exception 'inventory_movements is append-only' using errcode = '55000';
end;
$$;

revoke all on function seul.reject_inventory_history_mutation() from public, anon, authenticated, service_role;

create trigger inventory_movements_append_only
before update or delete or truncate on seul.inventory_movements
for each statement execute function seul.reject_inventory_history_mutation();

create trigger touch_updated_at before update on seul.inventory
for each row execute function seul.set_updated_at();

create trigger touch_updated_at before update on seul.store_settings
for each row execute function seul.set_updated_at();

revoke all on all tables in schema seul from public, anon, authenticated, service_role;
commit;
