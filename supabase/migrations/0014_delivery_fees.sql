-- Delivery fees nearer to what couriers charge, and free delivery for bigger orders.

-- Order subtotal (piasters) from which delivery is free. Null: no such offer. Admin → Settings.
alter table public.shop_settings add column free_shipping_from integer check (free_shipping_from > 0);
update public.shop_settings set free_shipping_from = 140000 where id = 1;

-- The first fees were placeholders below the couriers' prices (December 2026: about EGP 111 in
-- Cairo with VAT). Only fees still at the placeholder change, so the owner's own edits stay.
update public.shipping_zones z
set fee = v.fee
from (values
  ('Cairo', 6000, 9000), ('Giza', 6000, 9000), ('Alexandria', 7000, 9500),
  ('Qalyubia', 6500, 10500), ('Sharqia', 7000, 10500), ('Dakahlia', 7000, 10500),
  ('Gharbia', 7000, 10500), ('Monufia', 7000, 10500), ('Beheira', 7500, 10500),
  ('Kafr El Sheikh', 7500, 10500), ('Damietta', 7500, 10500), ('Port Said', 7500, 10500),
  ('Ismailia', 7500, 10500), ('Suez', 7500, 10500), ('Faiyum', 8000, 13500),
  ('Beni Suef', 8000, 13500), ('Minya', 8500, 13500), ('Asyut', 9000, 13500),
  ('Sohag', 9000, 13500), ('Qena', 9500, 13500), ('Luxor', 9500, 13500), ('Aswan', 10000, 13500),
  ('Red Sea', 10000, 15000), ('Matrouh', 10000, 15000), ('New Valley', 11000, 15000),
  ('North Sinai', 11000, 15000), ('South Sinai', 11000, 15000)
) as v(governorate, old_fee, fee)
where z.governorate_en = v.governorate and z.fee = v.old_fee;
