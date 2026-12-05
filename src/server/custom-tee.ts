import "server-only";
import type { Piasters } from "@/lib/price";
import type { Localized } from "@/lib/products";
import { createServiceClient } from "@/lib/supabase/server";

export type CustomTeeOffer = {
  /** The blank tee is switched on in Admin → Products and the owner has set a print price. */
  onSale: boolean;
  name: Localized;
  blankPrice: Piasters;
  printPrice: Piasters | null;
  secondSidePrice: Piasters;
  /** Null: sleeve prints not on sale. */
  sleevePrice: Piasters | null;
  variants: { id: string; size: string; color: string; stock: number }[];
};

/**
 * What a custom tee costs and which colours and sizes are in stock, for the Studio's Add to cart.
 * Display only: checkout prices everything again from the database.
 */
export async function getCustomTeeOffer(): Promise<CustomTeeOffer | null> {
  if (!process.env.SUPABASE_SECRET_KEY) return null;
  const db = createServiceClient();
  const [{ data: blank }, { data: settings }] = await Promise.all([
    db
      .from("products")
      .select("name_en, name_ar, base_price, is_active, product_variants(id, age_size, color, stock)")
      .eq("is_blank", true)
      .maybeSingle<{ name_en: string; name_ar: string; base_price: number; is_active: boolean; product_variants: { id: string; age_size: string; color: string; stock: number }[] }>(),
    db.from("shop_settings").select("custom_print_price, custom_second_side_price, custom_sleeve_price").eq("id", 1).maybeSingle(),
  ]);
  if (!blank) return null;
  const printPrice: number | null = settings?.custom_print_price ?? null;
  return {
    onSale: blank.is_active && printPrice !== null,
    name: { en: blank.name_en, ar: blank.name_ar },
    blankPrice: blank.base_price,
    printPrice,
    secondSidePrice: settings?.custom_second_side_price ?? 0,
    sleevePrice: settings?.custom_sleeve_price ?? null,
    variants: blank.product_variants.map((v) => ({ id: v.id, size: v.age_size, color: v.color, stock: v.stock })),
  };
}
