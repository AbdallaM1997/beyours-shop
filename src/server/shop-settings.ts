import "server-only";
import { createServiceClient } from "@/lib/supabase/server";

export type ShopSettings = { customPrintPrice: number | null; customSecondSidePrice: number; updatedAt: string | null };

export async function getShopSettings(): Promise<ShopSettings> {
  const { data } = await createServiceClient()
    .from("shop_settings")
    .select("custom_print_price, custom_second_side_price, updated_at")
    .eq("id", 1)
    .maybeSingle();
  return { customPrintPrice: data?.custom_print_price ?? null, customSecondSidePrice: data?.custom_second_side_price ?? 0, updatedAt: data?.updated_at ?? null };
}
