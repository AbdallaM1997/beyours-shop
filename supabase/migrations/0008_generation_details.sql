-- More detail on each AI Studio request, for the daily limits and the cost log.

alter table public.generations
  add column kind text not null default 'generate' check (kind in ('generate', 'edit')),
  -- Images returned to the customer (after the safety check).
  add column images integer not null default 0,
  -- Why a request was blocked (brand_or_character, unsafe, unsafe_result ...); null when it went through.
  add column reason text,
  -- Salted hash of the visitor's IP: a second daily limit that survives clearing cookies.
  add column ip_hash text;

create index generations_ip_idx on public.generations (ip_hash, created_at);
