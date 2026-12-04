-- Design check: the team approves each ordered custom design (or asks for changes) before printing.

alter table public.designs
  add column reviewed_by uuid references auth.users on delete set null,
  add column reviewed_at timestamptz;

create index designs_status_idx on public.designs (status, created_at) where status <> 'draft';

-- Design decisions show in the history of every order that uses the design.
alter table public.order_events drop constraint order_events_kind_check;
alter table public.order_events add constraint order_events_kind_check check (kind in ('placed', 'status', 'payment', 'design'));

/*
  review_design(design_id, from, to, note, actor) → boolean

  Staff decision on a design: approved, rejected (needs changes, with a note) or back to
  design_check. Only applies if the design is still in `from` (nobody changed it meanwhile).
  Refused once an order using the design is printing or later: its print files are in use.
  Who may decide is checked in the app (src/server/design-review-actions.ts).
*/
create or replace function public.review_design(p_design_id uuid, p_from design_status, p_to design_status, p_note text, p_actor uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if p_to not in ('approved', 'rejected', 'design_check') then
    raise exception 'bad_decision';
  end if;

  -- Lock the orders first, so an order can't move to printing while the decision changes.
  perform 1 from orders where id in (select order_id from order_items where design_id = p_design_id) for update;
  if exists (
    select 1 from order_items oi join orders o on o.id = oi.order_id
    where oi.design_id = p_design_id and o.status in ('printing', 'ready', 'shipped', 'delivered', 'returned')
  ) then
    raise exception 'design_locked';
  end if;

  update designs
    set status = p_to, review_note = nullif(p_note, ''), reviewed_by = p_actor, reviewed_at = now()
    where id = p_design_id and status = p_from;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    return false;
  end if;

  insert into order_events (order_id, kind, from_value, to_value, actor_id)
  select distinct oi.order_id, 'design', p_from::text, p_to::text, p_actor
  from order_items oi join orders o on o.id = oi.order_id
  where oi.design_id = p_design_id and o.status <> 'cancelled';
  return true;
end;
$$;

revoke all on function public.review_design(uuid, design_status, design_status, text, uuid) from public, anon, authenticated;
grant execute on function public.review_design(uuid, design_status, design_status, text, uuid) to service_role;

/*
  set_order_status, as in 0004, plus: an order only moves to printing when every custom design
  on it is approved (also checked in src/lib/order-status.ts). The order row is locked first so
  this can't race with review_design.
*/
create or replace function public.set_order_status(p_order_id uuid, p_from order_status, p_to order_status, p_actor uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  perform 1 from orders where id = p_order_id for update;
  if p_to = 'printing' and exists (
    select 1 from order_items oi join designs d on d.id = oi.design_id
    where oi.order_id = p_order_id and d.status <> 'approved'
  ) then
    return false;
  end if;
  update orders set status = p_to where id = p_order_id and status = p_from;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;
