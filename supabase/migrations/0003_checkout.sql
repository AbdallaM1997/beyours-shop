-- Checkout: extra order fields, and atomic place / cancel functions.
-- Prices are integers in piasters. Orders are only written through these functions,
-- which only the server (service role / secret key) may call.

alter table public.orders
  add column shipping_zone_id integer references public.shipping_zones,
  add column email text,
  add column notes text,
  add column locale text not null default 'ar' check (locale in ('ar', 'en')),
  add column paymob_transaction_id text;

create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create unique index orders_paymob_order_idx on public.orders (paymob_order_id) where paymob_order_id is not null;

-- Keep updated_at honest.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger orders_touch_updated_at before update on public.orders
  for each row execute function public.touch_updated_at();

/*
  place_order(order jsonb, items jsonb) → (id, number)

  order: { customer_id?, payment_method, subtotal, shipping_fee, total, customer_name, phone,
           email?, address (jsonb), shipping_zone_id, notes?, locale }
  items: [{ variant_id, qty, unit_price }]

  Locks each variant row, checks and decrements stock, then inserts the order and its items
  in one transaction. Raises 'out_of_stock:<variant_id>' if any line can't be filled.
  The caller (src/server/checkout.ts) has already recalculated prices from the database.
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

  -- Lock in a stable order (by variant id) so concurrent checkouts can't deadlock.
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

  insert into order_items (order_id, variant_id, qty, unit_price)
  select v_order_id, (value->>'variant_id')::uuid, (value->>'qty')::integer, (value->>'unit_price')::integer
  from jsonb_array_elements(p_items);

  return query select v_order_id, v_number;
end;
$$;

/*
  cancel_order(order_id) → boolean

  Marks the order cancelled and puts its stock back, once. Returns false if it was
  already cancelled / returned or doesn't exist. Used for failed online payments and
  for staff cancelling an order before it ships.
*/
create or replace function public.cancel_order(p_order_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_status order_status;
begin
  select status into v_status from orders where orders.id = p_order_id for update;
  if v_status is null or v_status in ('cancelled', 'returned', 'shipped', 'delivered') then
    return false;
  end if;

  update product_variants pv set stock = pv.stock + oi.qty
  from order_items oi where oi.order_id = p_order_id and pv.id = oi.variant_id;

  update orders set status = 'cancelled' where orders.id = p_order_id;
  return true;
end;
$$;

-- Only the server may call these.
revoke all on function public.place_order(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.cancel_order(uuid) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb) to service_role;
grant execute on function public.cancel_order(uuid) to service_role;
