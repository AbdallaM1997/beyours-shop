import "server-only";
import { GARMENTS, type Garment } from "@/lib/garments";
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

type BlankRow = {
  blank_garment: Garment;
  name_en: string;
  name_ar: string;
  base_price: number;
  is_active: boolean;
  product_variants: { id: string; age_size: string; color: string; stock: number }[];
};

/**
 * What a custom garment costs and which colours and sizes are in stock, for each garment, for the
 * Studio's Add to cart (null: no blank for it). Display only: checkout prices everything again
 * from the database.
 */
export async function getCustomOffers(): Promise<Record<Garment, CustomTeeOffer | null> | null> {
  if (!process.env.SUPABASE_SECRET_KEY) return null;
  const db = createServiceClient();
  const [{ data: blanks }, { data: settings }] = await Promise.all([
    db
      .from("products")
      .select("blank_garment, name_en, name_ar, base_price, is_active, product_variants(id, age_size, color, stock)")
      .eq("is_blank", true)
      .returns<BlankRow[]>(),
    db.from("shop_settings").select("custom_print_price, custom_second_side_price, custom_sleeve_price").eq("id", 1).maybeSingle(),
  ]);
  const printPrice: number | null = settings?.custom_print_price ?? null;
  const offer = (blank: BlankRow | undefined): CustomTeeOffer | null =>
    blank
      ? {
          onSale: blank.is_active && printPrice !== null,
          name: { en: blank.name_en, ar: blank.name_ar },
          blankPrice: blank.base_price,
          printPrice,
          secondSidePrice: settings?.custom_second_side_price ?? 0,
          sleevePrice: settings?.custom_sleeve_price ?? null,
          variants: blank.product_variants.map((v) => ({ id: v.id, size: v.age_size, color: v.color, stock: v.stock })),
        }
      : null;
  return Object.fromEntries(GARMENTS.map((g) => [g, offer(blanks?.find((b) => b.blank_garment === g))])) as Record<Garment, CustomTeeOffer | null>;
}

/** The custom tee's offer (see getCustomOffers). */
export async function getCustomTeeOffer(garment: Garment = "tee"): Promise<CustomTeeOffer | null> {
  return (await getCustomOffers())?.[garment] ?? null;
}
