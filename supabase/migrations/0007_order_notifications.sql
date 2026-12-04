-- Customer messages sent about an order (email now, SMS later). One row per order, message and
-- channel: the server inserts the row before sending, so a retried webhook or a double click
-- never sends the same message twice. Written only with the secret key (no insert policy).

create table public.order_notifications (
  order_id uuid not null references public.orders on delete cascade,
  kind text not null check (kind in ('placed', 'shipped', 'delivered', 'cancelled', 'refunded')),
  channel text not null default 'email' check (channel in ('email', 'sms')),
  -- The provider's message id (Resend), once it accepted the message.
  provider_id text,
  created_at timestamptz not null default now(),
  primary key (order_id, kind, channel)
);

alter table public.order_notifications enable row level security;
create policy "staff read order notifications" on public.order_notifications for select using (public.is_staff());
