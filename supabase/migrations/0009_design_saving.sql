-- Saving Studio designs: the browser uploads the files with signed URLs, the server records them.

alter table public.designs
  drop column preview_url,
  drop column print_file_url,
  add column color text,
  add column size text,
  -- Print files in the private `print-files` bucket, per side: {"front": "<id>/front.png", "back": ...}
  add column print_paths jsonb not null default '{}'::jsonb,
  -- Small tee picture in the private `uploads` bucket, for the account page, cart and admin.
  add column preview_path text,
  -- Layer pictures (AI art, photos, stickers) in `uploads`; canvas_json refers to them as "asset:<n>".
  add column asset_paths text[] not null default '{}',
  -- Salted IP hash for the daily save limit (same hash as generations).
  add column ip_hash text,
  -- Set once the server has checked every uploaded file; null while the upload is in progress.
  add column saved_at timestamptz;

create index designs_owner_idx on public.designs (owner_id, created_at desc);
create index designs_visitor_idx on public.designs (visitor_id, created_at desc);
create index designs_ip_idx on public.designs (ip_hash, created_at);
create index order_items_design_idx on public.order_items (design_id) where design_id is not null;

-- Designs are written by the server only (it checks the files, limits and status), never from the browser.
drop policy if exists "create own designs" on public.designs;

-- Both buckets stay private. The server hands out short signed URLs; staff can read the files
-- with their own session for the design review queue.
update storage.buckets
  set file_size_limit = 15 * 1024 * 1024, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
  where id = 'uploads';
update storage.buckets
  set file_size_limit = 40 * 1024 * 1024, allowed_mime_types = array['image/png']
  where id = 'print-files';

create policy "staff read design files" on storage.objects for select to authenticated
  using (bucket_id in ('uploads', 'print-files') and public.is_staff());
