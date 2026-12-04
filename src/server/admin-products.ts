"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { missingVariants, parseStockForm, productSchema } from "@/lib/admin-products";
import { fieldErrors } from "@/lib/checkout";
import { TEE_COLORS } from "@/lib/products";
import { createClient } from "@/lib/supabase/server";
import type { StaffRole } from "@/lib/auth";
import { getStaff } from "./session";

/** `values` echoes what was typed, because React clears a form after its action runs. */
export type ProductFormState = { error?: string; fields?: Record<string, string>; saved?: boolean; values?: Record<string, string> };

function typed(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData) if (typeof v === "string") out[k] = k in out ? `${out[k]},${v}` : v;
  return out;
}
export type StockFormState = { error?: string; saved?: number };

const uuid = z.uuid();

async function requireRole(roles: StaffRole[]) {
  const staff = await getStaff();
  return staff && roles.includes(staff.role) ? staff : null;
}

/** Storefront pages (home, shop, product) show catalogue data: refresh them after edits. */
function refreshStorefront() {
  revalidatePath("/", "layout");
}

/** Create or update a product. Owner only. The slug is fixed once created (it's in shared links). */
export async function saveProduct(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  if (!(await requireRole(["owner"]))) return { error: "Only the owner can edit products." };

  const id = String(formData.get("id") ?? "");
  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  const values = typed(formData);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fields: fieldErrors(parsed.error), values };
  const { price, slug, ...rest } = parsed.data;
  const supabase = await createClient();

  if (id) {
    if (!uuid.safeParse(id).success) return { error: "Product not found." };
    const { data, error } = await supabase.from("products").update({ ...rest, base_price: price }).eq("id", id).select("id");
    if (error || !data?.length) return { error: "Couldn't save the product.", values };
    refreshStorefront();
    return { saved: true };
  }

  // New product: also create stock rows (at 0) for every size in the chosen colours.
  const colors = formData.getAll("colors").map(String).filter((c) => (TEE_COLORS as readonly string[]).includes(c));
  if (colors.length === 0) return { error: "Pick at least one colour.", fields: { colors: "required" }, values };

  const { data: created, error } = await supabase.from("products").insert({ ...rest, slug, base_price: price }).select("id").single();
  if (error || !created) {
    if (error?.code === "23505") return { error: "That web address is already used.", fields: { slug: "taken" }, values };
    return { error: "Couldn't create the product.", values };
  }
  const variants = colors.flatMap((c) => missingVariants(slug, c, [])).map((v) => ({ ...v, product_id: created.id }));
  const { error: variantError } = await supabase.from("product_variants").insert(variants);
  if (variantError) console.error("saveProduct: variants", variantError.message);

  refreshStorefront();
  redirect(`/admin/products/${created.id}?created=1`);
}

/** Save the stock grid. Owner and fulfilment. */
export async function saveStock(_prev: StockFormState, formData: FormData): Promise<StockFormState> {
  if (!(await requireRole(["owner", "fulfilment"]))) return { error: "Only the owner or fulfilment can change stock." };
  const productId = String(formData.get("productId") ?? "");
  if (!uuid.safeParse(productId).success) return { error: "Product not found." };

  const parsed = parseStockForm(formData.entries());
  if (!parsed.ok) return { error: "Stock must be a whole number from 0 to 10,000." };

  const supabase = await createClient();
  const results = await Promise.all(
    parsed.updates.map((u) => supabase.from("product_variants").update({ stock: u.stock }).eq("id", u.id).eq("product_id", productId).select("id")),
  );
  if (results.some((r) => r.error)) return { error: "Some stock numbers couldn't be saved. Refresh and try again." };

  refreshStorefront();
  return { saved: results.reduce((n, r) => n + (r.data?.length ?? 0), 0) };
}

/** Add a colour to a product: one stock row per age size, starting at 0. Owner only. */
export async function addColor(_prev: StockFormState, formData: FormData): Promise<StockFormState> {
  if (!(await requireRole(["owner"]))) return { error: "Only the owner can add colours." };
  const productId = String(formData.get("productId") ?? "");
  const color = String(formData.get("color") ?? "");
  if (!uuid.safeParse(productId).success || !(TEE_COLORS as readonly string[]).includes(color)) return { error: "Pick a colour." };

  const supabase = await createClient();
  const { data: product } = await supabase.from("products").select("slug, product_variants(age_size, color)").eq("id", productId).maybeSingle();
  if (!product) return { error: "Product not found." };
  const rows = missingVariants(product.slug, color, product.product_variants).map((v) => ({ ...v, product_id: productId }));
  if (rows.length) {
    const { error } = await supabase.from("product_variants").insert(rows);
    if (error) return { error: "Couldn't add the colour." };
  }
  revalidatePath(`/admin/products/${productId}`);
  return { saved: rows.length };
}
