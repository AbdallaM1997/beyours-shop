-- Garments (M6): the Studio designs hoodies and sweatshirts as well as tees. Each garment is its own hidden blank
-- product (slug `custom-<garment>`) with its own price, stock per size × colour and on/off switch
-- in Admin → Products; the print prices in shop_settings are shared. A design records the garment
-- it was made on, and checkout only prints it on that garment's blank.

-- Which garment a blank is (null for ready-made products). One blank per garment.
alter table public.products
  add column blank_garment text check (blank_garment in ('tee', 'hoodie', 'sweatshirt'));
update public.products set blank_garment = 'tee' where is_blank;
alter table public.products
  add constraint products_blank_has_garment check (is_blank = (blank_garment is not null));
drop index if exists public.products_one_blank;
create unique index products_one_blank_per_garment on public.products (blank_garment) where is_blank;

comment on column public.products.blank_garment is
  'For a Studio blank (is_blank): the garment it is (tee, hoodie, sweatshirt). Null for ready-made products.';

-- The hoodie and sweatshirt blanks: off and at no price until the owner sets them, no stock yet.
insert into public.products (slug, name_ar, name_en, description_ar, description_en, category, base_price, display_color, is_customizable, is_active, is_blank, blank_garment)
values
  (
    'custom-hoodie', 'هودي بتصميمك', 'Custom hoodie',
    'هودي سادة بنطبع عليه التصميم اللي عملته في الاستوديو.', 'A plain hoodie printed with the design you made in the Studio.',
    'unisex', 0, 'white', true, false, true, 'hoodie'
  ),
  (
    'custom-sweatshirt', 'سويتشيرت بتصميمك', 'Custom sweatshirt',
    'سويتشيرت سادة بنطبع عليه التصميم اللي عملته في الاستوديو.', 'A plain sweatshirt printed with the design you made in the Studio.',
    'unisex', 0, 'white', true, false, true, 'sweatshirt'
  )
on conflict (slug) do nothing;

insert into public.product_variants (product_id, age_size, color, stock, sku)
select p.id, s.size, c.color, 0, 'CUSTOM-' || upper(p.blank_garment) || '-' || s.size || '-' || upper(c.color)
from public.products p
cross join (values ('2-3'), ('4-5'), ('6-7'), ('8-9'), ('10-11'), ('12-14')) as s(size)
cross join (values ('white'), ('blue'), ('pink'), ('yellow'), ('lime'), ('black')) as c(color)
where p.slug in ('custom-hoodie', 'custom-sweatshirt')
on conflict (sku) do nothing;

-- The garment a design was made on (every design before this was a tee).
alter table public.designs
  add column garment text not null default 'tee' check (garment in ('tee', 'hoodie', 'sweatshirt'));

comment on column public.designs.garment is
  'What the design prints on (tee, hoodie, sweatshirt): it must match the blank it is ordered on.';
