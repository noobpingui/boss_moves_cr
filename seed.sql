-- DEVELOPMENT SAMPLE DATA. Invented products to build and test the storefront against.
-- Never run this against production. Re-runnable: every insert skips rows that already exist.
-- Run locally with: aws amplifygen3 local backend seed

-- Categories: a small tree (Ropa > Camisetas, Hoodies; Accesorios > Gorras, Stickers).
insert into public.category (name, slug, sort_order) values
  ('Ropa', 'ropa', 1),
  ('Accesorios', 'accesorios', 2)
on conflict (slug) do nothing;

insert into public.category (parent_id, name, slug, sort_order)
select p.id, c.name, c.slug, c.sort_order
from (values
  ('ropa', 'Camisetas', 'camisetas', 1),
  ('ropa', 'Hoodies', 'hoodies', 2),
  ('accesorios', 'Gorras', 'gorras', 1),
  ('accesorios', 'Stickers', 'stickers', 2)
) as c (parent_slug, name, slug, sort_order)
join public.category p on p.slug = c.parent_slug
on conflict (slug) do nothing;

-- Products. `retired-tee` is inactive on purpose: public queries must not show it.
insert into public.product (category_id, name, slug, description, is_active)
select cat.id, p.name, p.slug, p.description, p.is_active
from (values
  ('camisetas', 'Classic Tee', 'classic-tee', 'Heavyweight cotton tee with the Boss Moves logo.', true),
  ('camisetas', 'Retired Tee', 'retired-tee', 'Old design, no longer sold.', false),
  ('hoodies', 'Boss Hoodie', 'boss-hoodie', 'Fleece hoodie, oversized fit.', true),
  ('gorras', 'Snapback Cap', 'snapback-cap', null, true),
  ('stickers', 'Sticker Pack', 'sticker-pack', 'Five vinyl stickers.', true)
) as p (category_slug, name, slug, description, is_active)
join public.category cat on cat.slug = p.category_slug
on conflict (slug) do nothing;

-- Variants. Cap and sticker pack have no size (NULL); the sticker pack has no color either.
-- The hoodie is on sale (compare_at_price_crc is the old, higher price). Some stock is 0.
insert into public.product_variant (product_id, sku, size, color, price_crc, compare_at_price_crc, stock)
select p.id, v.sku, v.size, v.color, v.price_crc, v.compare_at_price_crc, v.stock
from (values
  ('classic-tee', 'TEE-BLK-S', 'S', 'Black', 12500, null, 10),
  ('classic-tee', 'TEE-BLK-M', 'M', 'Black', 12500, null, 8),
  ('classic-tee', 'TEE-BLK-L', 'L', 'Black', 12500, null, 0),
  ('classic-tee', 'TEE-WHT-M', 'M', 'White', 12500, null, 5),
  ('retired-tee', 'OLD-BLK-M', 'M', 'Black', 9000, null, 3),
  ('boss-hoodie', 'HOOD-GRY-M', 'M', 'Gray', 29900, 34900, 4),
  ('boss-hoodie', 'HOOD-GRY-L', 'L', 'Gray', 29900, 34900, 2),
  ('snapback-cap', 'CAP-BLK', null, 'Black', 9900, null, 15),
  ('sticker-pack', 'STK-PACK', null, null, 3500, null, 50)
) as v (product_slug, sku, size, color, price_crc, compare_at_price_crc, stock)
join public.product p on p.slug = v.product_slug
on conflict (sku) do nothing;

-- Images. There is no natural unique key, so skip a row if the same URL already exists.
-- The files do not exist yet: they are placeholders for the storefront stage.
insert into public.product_image (product_id, url, alt_text, sort_order)
select p.id, i.url, i.alt_text, i.sort_order
from (values
  ('classic-tee', '/products/classic-tee-front.jpg', 'Classic Tee, front', 1),
  ('classic-tee', '/products/classic-tee-back.jpg', 'Classic Tee, back', 2),
  ('boss-hoodie', '/products/boss-hoodie-front.jpg', 'Boss Hoodie, front', 1),
  ('snapback-cap', '/products/snapback-cap.jpg', null, 1)
) as i (product_slug, url, alt_text, sort_order)
join public.product p on p.slug = i.product_slug
where not exists (
  select 1 from public.product_image x where x.product_id = p.id and x.url = i.url
);
