-- Custom tees: a hidden blank tee whose stock is used for Studio designs, the print prices,
-- and place_order learning about designs.

-- The blank tee for custom designs. Never listed in the shop; its price, stock and on/off switch
-- ("Show in the shop" = custom tees on sale) are managed in Admin → Products like any other tee.
alter table public.products add column is_blank boolean not null default false;
create unique index products_one_blank on public.products (is_blank) where is_blank;

insert into public.products (slug, name_ar, name_en, description_ar, description_en, category, base_price, display_color, is_customizable, is_active, is_blank)
values (
  'custom-tee', 'تيشيرت بتصميمك', 'Custom tee',
  'تيشيرت سادة بنطبع عليه التصميم اللي عملته في الاستوديو.', 'A plain tee printed with the design you made in the Studio.',
  'unisex', 0, 'white', true, false, true
)
on conflict (slug) do nothing;

insert into public.product_variants (product_id, age_size, color, stock, sku)
select p.id, s.size, c.color, 0, 'CUSTOM-TEE-' || s.size || '-' || upper(c.color)
from public.products p
cross join (values ('2-3'), ('4-5'), ('6-7'), ('8-9'), ('10-11'), ('12-14')) as s(size)
cross join (values ('white'), ('blue'), ('pink'), ('yellow'), ('lime'), ('black')) as c(color)
where p.slug = 'custom-tee'
on conflict (sku) do nothing;

-- Shop-wide settings (one row). Starts with the custom print prices; more come with Admin → Settings.
create table public.shop_settings (
  id smallint primary key default 1 check (id = 1),
  -- Price of printing one side, in piasters. Null: custom tees are not on sale yet.
  custom_print_price integer check (custom_print_price >= 0),
  -- Added when the design prints on both front and back.
  custom_second_side_price integer not null default 0 check (custom_second_side_price >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
insert into public.shop_settings (id) values (1) on conflict do nothing;

alter table public.shop_settings enable row level security;
create policy "public reads shop settings" on public.shop_settings for select using (true);
-- Only the owner changes prices (also checked in the server action).
create policy "owner updates shop settings" on public.shop_settings for update
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'owner'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'owner'));
create trigger shop_settings_touch before update on public.shop_settings for each row execute function public.touch_updated_at();

/*
  place_order(order jsonb, items jsonb) → (id, number)

  items: [{ variant_id, qty, unit_price, custom_print_price?, design_id? }]

  As before (0003), plus: custom lines carry their print price and design, and every ordered
  design moves from draft to design_check so the team reviews it before printing (CLAUDE.md).
*/
create or replace function public.place_order(p_order jsonb, p_items jsonb)
returns table (id uuid, number bigint)
language plpgsql security definer set search_path = public as $$
declare
  v_item jsonb;
  v_stock integer;
  v_order_id uuid;
  v_number bigint;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_order';
  end if;

  -- Lock in a stable order (by variant id) so concurrent checkouts can't deadlock. Two custom
  -- lines on the same blank variant are checked one after the other against the remaining stock.
  for v_item in select value from jsonb_array_elements(p_items) order by value->>'variant_id' loop
    select pv.stock into v_stock from product_variants pv where pv.id = (v_item->>'variant_id')::uuid for update;
    if v_stock is null or v_stock < (v_item->>'qty')::integer then
      raise exception 'out_of_stock:%', v_item->>'variant_id';
    end if;
    update product_variants set stock = stock - (v_item->>'qty')::integer where product_variants.id = (v_item->>'variant_id')::uuid;
  end loop;

  insert into orders (customer_id, payment_method, subtotal, shipping_fee, total, customer_name, phone, email,
                      address, shipping_zone_id, notes, locale)
  values (
    nullif(p_order->>'customer_id', '')::uuid,
    (p_order->>'payment_method')::payment_method,
    (p_order->>'subtotal')::integer,
    (p_order->>'shipping_fee')::integer,
    (p_order->>'total')::integer,
    p_order->>'customer_name',
    p_order->>'phone',
    nullif(p_order->>'email', ''),
    p_order->'address',
    (p_order->>'shipping_zone_id')::integer,
    nullif(p_order->>'notes', ''),
    coalesce(p_order->>'locale', 'ar')
  )
  returning orders.id, orders.number into v_order_id, v_number;

  insert into order_items (order_id, variant_id, qty, unit_price, custom_print_price, design_id)
  select v_order_id, (value->>'variant_id')::uuid, (value->>'qty')::integer, (value->>'unit_price')::integer,
         coalesce((value->>'custom_print_price')::integer, 0), nullif(value->>'design_id', '')::uuid
  from jsonb_array_elements(p_items);

  update designs set status = 'design_check'
  where status = 'draft'
    and designs.id in (select nullif(value->>'design_id', '')::uuid from jsonb_array_elements(p_items));

  return query select v_order_id, v_number;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb) to service_role;
