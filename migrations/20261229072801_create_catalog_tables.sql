-- Catalog schema: category, product, product_variant, product_image.
-- Design: docs/data-model.md. Rules that matter here:
--   * money is whole colones in an integer column;
--   * stock and price live on the variant;
--   * nothing sold is deleted (foreign keys use ON DELETE RESTRICT; use is_active instead);
--   * absence is NULL, never an empty string.
--
-- Tables are closed to the Data API: RLS is enabled and no grants are given to
-- anon/authenticated. Only the server (direct connection) reads and writes them.

-- ---------------------------------------------------------------- category
create table public.category (
  id         uuid primary key default gen_random_uuid(),
  parent_id  uuid references public.category (id) on delete restrict,
  name       text not null check (length(trim(name)) > 0),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sort_order integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);

create index category_parent_id_idx on public.category (parent_id);

-- ----------------------------------------------------------------- product
create table public.product (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.category (id) on delete restrict,
  name        text not null check (length(trim(name)) > 0),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text check (description is null or length(trim(description)) > 0),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index product_category_id_idx on public.product (category_id);

-- ---------------------------------------------------------- product_variant
create table public.product_variant (
  id                   uuid primary key default gen_random_uuid(),
  product_id           uuid not null references public.product (id) on delete restrict,
  sku                  text not null unique check (length(trim(sku)) > 0),
  size                 text check (size is null or length(trim(size)) > 0),
  color                text check (color is null or length(trim(color)) > 0),
  price_crc            integer not null check (price_crc >= 0),
  compare_at_price_crc integer check (compare_at_price_crc is null or compare_at_price_crc > price_crc),
  stock                integer not null default 0 check (stock >= 0),
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- A product cannot have two variants with the same size and color. NULLS NOT DISTINCT makes
  -- two NULLs count as equal, so "no size, no color" can exist only once per product.
  -- This index also serves lookups by product_id, so no separate index is needed.
  unique nulls not distinct (product_id, size, color)
);

-- -------------------------------------------------------------- product_image
create table public.product_image (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.product (id) on delete cascade,
  url        text not null check (length(trim(url)) > 0),
  alt_text   text check (alt_text is null or length(trim(alt_text)) > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index product_image_product_id_sort_order_idx on public.product_image (product_id, sort_order);

-- ------------------------------------------------- closed by default + updated_at
alter table public.category        enable row level security;
alter table public.product         enable row level security;
alter table public.product_variant enable row level security;
alter table public.product_image   enable row level security;

create trigger set_updated_at before update on public.category
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.product
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.product_variant
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.product_image
  for each row execute function public.set_updated_at();
