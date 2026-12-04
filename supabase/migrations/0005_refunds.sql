-- Paymob refunds: remember the refund (or void) transaction and record who refunded.

alter table public.orders add column paymob_refund_id text;

/*
  mark_refunded(order_id, refund_id, actor) → boolean
  Called after Paymob confirmed a refund or void. Only changes a paid order, once.
  The order_events trigger logs it with the staff member as actor.
*/
create or replace function public.mark_refunded(p_order_id uuid, p_refund_id text, p_actor uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  update orders set payment_status = 'refunded', paymob_refund_id = coalesce(p_refund_id, paymob_refund_id)
  where id = p_order_id and payment_status = 'paid';
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke all on function public.mark_refunded(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.mark_refunded(uuid, text, uuid) to service_role;
