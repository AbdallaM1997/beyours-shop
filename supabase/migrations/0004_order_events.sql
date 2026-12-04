-- Order history for the admin order page, plus an internal staff note on each order.

alter table public.orders add column staff_note text;

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders on delete cascade,
  kind text not null check (kind in ('placed', 'status', 'payment')),
  from_value text,
  to_value text not null,
  -- Staff member who made the change; null for the customer, Paymob or the system.
  actor_id uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

alter table public.order_events enable row level security;
create policy "staff read order events" on public.order_events for select using (public.is_staff());

/*
  Every insert and every status / payment change on orders is written here by a trigger,
  so the history is complete whichever code path made the change. Staff functions below
  set app.actor for their transaction so the event records who did it.
*/
create or replace function public.log_order_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := nullif(current_setting('app.actor', true), '')::uuid;
begin
  if tg_op = 'INSERT' then
    insert into order_events (order_id, kind, to_value, actor_id) values (new.id, 'placed', new.status::text, v_actor);
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into order_events (order_id, kind, from_value, to_value, actor_id)
    values (new.id, 'status', old.status::text, new.status::text, v_actor);
  end if;
  if new.payment_status is distinct from old.payment_status then
    insert into order_events (order_id, kind, from_value, to_value, actor_id)
    values (new.id, 'payment', old.payment_status::text, new.payment_status::text, v_actor);
  end if;
  return new;
end;
$$;

create trigger orders_log_event after insert or update of status, payment_status on public.orders
  for each row execute function public.log_order_event();

/*
  set_order_status(order_id, from, to, actor) → boolean
  Staff status change. Only applies if the order is still in `from` (nobody changed it meanwhile).
  The allowed transitions are checked in the app (src/lib/order-status.ts) before calling this.
*/
create or replace function public.set_order_status(p_order_id uuid, p_from order_status, p_to order_status, p_actor uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  update orders set status = p_to where id = p_order_id and status = p_from;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

-- Staff cancel: same as cancel_order, but records who did it.
create or replace function public.staff_cancel_order(p_order_id uuid, p_actor uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  return cancel_order(p_order_id);
end;
$$;

revoke all on function public.log_order_event() from public, anon, authenticated;
revoke all on function public.set_order_status(uuid, order_status, order_status, uuid) from public, anon, authenticated;
revoke all on function public.staff_cancel_order(uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_order_status(uuid, order_status, order_status, uuid) to service_role;
grant execute on function public.staff_cancel_order(uuid, uuid) to service_role;
