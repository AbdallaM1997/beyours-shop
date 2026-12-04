-- Product photos: a public Storage bucket that only staff can write to.
-- products.images (text[], from 0001) holds object paths like "<product id>/<uuid>.webp", first = main photo.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone can view photos through the public URL; only staff upload, replace or delete them.
create policy "staff upload product images" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_staff());
create policy "staff update product images" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_staff())
  with check (bucket_id = 'product-images' and public.is_staff());
create policy "staff delete product images" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_staff());
-- Staff can list the bucket (used to check an upload exists before saving it on a product).
create policy "staff list product images" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and public.is_staff());

-- At most 8 photos per product.
alter table public.products add constraint products_images_max check (cardinality(images) <= 8);
