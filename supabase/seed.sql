-- Sample data for local development.
insert into public.products (slug, name_ar, name_en, category, base_price, display_color) values
  ('thunder-kid-tee', 'تيشيرت ثاندر كيد', 'Thunder Kid Tee', 'boys', 45000, 'white'),
  ('big-mouth-tee', 'تيشيرت بيج ماوث', 'Big Mouth Tee', 'unisex', 48000, 'yellow'),
  ('peace-out-tee', 'تيشيرت بيس أوت', 'Peace Out Tee', 'girls', 42000, 'pink'),
  ('electric-blue-tee', 'تيشيرت إلكتريك بلو', 'Electric Blue Tee', 'boys', 49000, 'blue');

insert into public.product_variants (product_id, age_size, color, stock, sku)
select p.id, s.size, c.color, 20, upper(p.slug) || '-' || s.size || '-' || c.color
from public.products p
cross join (values ('2-3'), ('4-5'), ('6-7'), ('8-9'), ('10-11'), ('12-14')) as s(size)
cross join (values ('white'), ('blue'), ('pink'), ('yellow')) as c(color);

-- Placeholder fees (piasters) — replace with your courier's real prices.
insert into public.shipping_zones (governorate_en, governorate_ar, fee) values
  ('Cairo', 'القاهرة', 9000), ('Giza', 'الجيزة', 9000), ('Alexandria', 'الإسكندرية', 9500),
  ('Qalyubia', 'القليوبية', 10500), ('Sharqia', 'الشرقية', 10500), ('Dakahlia', 'الدقهلية', 10500),
  ('Gharbia', 'الغربية', 10500), ('Monufia', 'المنوفية', 10500), ('Beheira', 'البحيرة', 10500),
  ('Kafr El Sheikh', 'كفر الشيخ', 10500), ('Damietta', 'دمياط', 10500), ('Port Said', 'بورسعيد', 10500),
  ('Ismailia', 'الإسماعيلية', 10500), ('Suez', 'السويس', 10500), ('Faiyum', 'الفيوم', 13500),
  ('Beni Suef', 'بني سويف', 13500), ('Minya', 'المنيا', 13500), ('Asyut', 'أسيوط', 13500),
  ('Sohag', 'سوهاج', 13500), ('Qena', 'قنا', 13500), ('Luxor', 'الأقصر', 13500), ('Aswan', 'أسوان', 13500),
  ('Red Sea', 'البحر الأحمر', 15000), ('Matrouh', 'مطروح', 15000), ('New Valley', 'الوادي الجديد', 15000),
  ('North Sinai', 'شمال سيناء', 15000), ('South Sinai', 'جنوب سيناء', 15000);
