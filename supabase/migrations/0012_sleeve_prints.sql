-- Sleeve prints (M6): the Studio now prints on the left and right sleeves as well as the front
-- and back. Each printed sleeve adds this price (piasters) to the custom print price.
-- Null: sleeve prints are not on sale yet (the Studio and checkout refuse designs that use them).
-- Print files for sleeves are 8 × 8 cm at 300 DPI (945 × 945 px), stored like the others as
-- `<designId>/leftSleeve.png` / `rightSleeve.png` in designs.print_paths.

alter table public.shop_settings
  add column custom_sleeve_price integer check (custom_sleeve_price >= 0);

comment on column public.shop_settings.custom_sleeve_price is
  'Added per printed sleeve (piasters). Null: sleeve prints not on sale.';
