import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AdminVariant = { id: string; age_size: string; color: string; stock: number; sku: string };
export type AdminProduct = {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  category: string;
  base_price: number;
  display_color: string;
  is_active: boolean;
  is_customizable: boolean;
  /** The hidden blank tee used for Studio designs. */
  is_blank: boolean;
  images: string[];
  created_at: string;
  product_variants: AdminVariant[];
};

const SELECT =
  "id, slug, name_en, name_ar, description_en, description_ar, category, base_price, display_color, is_active, is_customizable, is_blank, images, created_at, product_variants(id, age_size, color, stock, sku)";

/** Every product, hidden ones included. Uses the staff member's session, so RLS applies. */
export async function listAllProducts(): Promise<AdminProduct[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("products").select(SELECT).order("created_at", { ascending: false }).returns<AdminProduct[]>();
  if (error) console.error("listAllProducts", error.message);
  return data ?? [];
}

export async function getProductForAdmin(id: string): Promise<AdminProduct | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("products").select(SELECT).eq("id", id).maybeSingle<AdminProduct>();
  if (error) console.error("getProductForAdmin", error.message);
  return data;
}
