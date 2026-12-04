"use server";

import { revalidatePath } from "next/cache";
import { parsePrintPricesForm } from "@/lib/shop-settings";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "./session";

export type PricesFormState = { error?: string; fields?: Record<string, string>; saved?: boolean; values?: Record<string, string> };

/** Save the custom print prices. Owner only (RLS checks it again). */
export async function saveCustomPrices(_prev: PricesFormState, formData: FormData): Promise<PricesFormState> {
  const staff = await getStaff();
  if (staff?.role !== "owner") return { error: "Only the owner can change prices." };

  const values = { printPrice: String(formData.get("printPrice") ?? ""), secondSidePrice: String(formData.get("secondSidePrice") ?? "") };
  const parsed = parsePrintPricesForm(values);
  if (!parsed.ok) return { error: "Please fix the highlighted fields.", fields: parsed.fields, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shop_settings")
    .update({ custom_print_price: parsed.prices.printPrice, custom_second_side_price: parsed.prices.secondSidePrice, updated_by: staff.id })
    .eq("id", 1)
    .select("id");
  if (error || !data?.length) return { error: "Couldn't save the prices.", values };
  // The Studio shows the price and the Add to cart button.
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
  return { saved: true };
}
