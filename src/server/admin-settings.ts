"use server";

import { revalidatePath } from "next/cache";
import { checkRoleChange, parseAddMemberForm, parseFreeFrom, parseShippingForm } from "@/lib/admin-settings";
import { parsePrintPricesForm } from "@/lib/shop-settings";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { findUserIdByEmail } from "./admin-team";
import { getStaff } from "./session";

export type PricesFormState = { error?: string; fields?: Record<string, string>; saved?: boolean; values?: Record<string, string> };

/** Save the custom print prices. Owner only (RLS checks it again). */
export async function saveCustomPrices(_prev: PricesFormState, formData: FormData): Promise<PricesFormState> {
  const staff = await getStaff();
  if (staff?.role !== "owner") return { error: "Only the owner can change prices." };

  const values = {
    printPrice: String(formData.get("printPrice") ?? ""),
    secondSidePrice: String(formData.get("secondSidePrice") ?? ""),
    sleevePrice: String(formData.get("sleevePrice") ?? ""),
  };
  const parsed = parsePrintPricesForm(values);
  if (!parsed.ok) return { error: "Please fix the highlighted fields.", fields: parsed.fields, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shop_settings")
    .update({
      custom_print_price: parsed.prices.printPrice,
      custom_second_side_price: parsed.prices.secondSidePrice,
      custom_sleeve_price: parsed.prices.sleevePrice,
      updated_by: staff.id,
    })
    .eq("id", 1)
    .select("id");
  if (error || !data?.length) return { error: "Couldn't save the prices.", values };
  // The Studio shows the price and the Add to cart button.
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
  return { saved: true };
}

export type ShippingFormState = { error?: string; fields?: Record<string, string>; saved?: number; values?: Record<string, string> };

/** Save delivery fees and times per governorate. Owner only (RLS lets staff write; the owner check is here). */
export async function saveShippingFees(_prev: ShippingFormState, formData: FormData): Promise<ShippingFormState> {
  const staff = await getStaff();
  if (staff?.role !== "owner") return { error: "Only the owner can change delivery fees." };

  const supabase = await createClient();
  const { data: zones, error: loadError } = await supabase.from("shipping_zones").select("id, fee, days");
  if (loadError || !zones) return { error: "Couldn't load the delivery fees." };

  const values = Object.fromEntries([...formData.entries()].filter(([k, v]) => /^((fee|days):\d+|freeFrom)$/.test(k) && typeof v === "string")) as Record<string, string>;
  const parsed = parseShippingForm(formData.entries(), zones);
  const freeFrom = parseFreeFrom(values.freeFrom ?? "");
  if (!parsed.ok || !freeFrom.ok) {
    return { error: "Please fix the highlighted fields.", fields: { ...(parsed.ok ? {} : parsed.fields), ...(freeFrom.ok ? {} : { freeFrom: "price" }) }, values };
  }

  for (const u of parsed.updates) {
    const { data, error } = await supabase.from("shipping_zones").update({ fee: u.fee, days: u.days }).eq("id", u.id).select("id");
    if (error || !data?.length) return { error: "Couldn't save every fee. Refresh to see what was saved.", values };
  }
  const { data: settings, error: settingsError } = await supabase
    .from("shop_settings")
    .update({ free_shipping_from: freeFrom.value, updated_by: staff.id })
    .eq("id", 1)
    .select("id");
  if (settingsError || !settings?.length) return { error: "The fees are saved, but the free delivery amount isn't. Try again.", values };
  // Checkout, the cart and the Shipping & returns page read these.
  revalidatePath("/", "layout");
  return { saved: parsed.updates.length };
}

export type TeamActionState = { error?: string; ok?: string; fields?: Record<string, string>; email?: string };

const ROLE_ERRORS = {
  notOwner: "Only the owner can change the team.",
  self: "You can't change your own role. Another owner can.",
  same: "They already have that role.",
  invalid: "Pick a role.",
} as const;

/** Give a team member another role, or take away staff access ("customer"). Owner only. */
export async function changeStaffRole(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  const staff = await getStaff();
  if (!staff) return { error: "Please log in again." };
  const userId = String(formData.get("userId") ?? "");
  const to = String(formData.get("role") ?? "");

  const db = createServiceClient();
  const { data: target } = await db.from("profiles").select("id, role").eq("id", userId).maybeSingle();
  if (!target) return { error: "Team member not found." };
  const check = checkRoleChange(staff, target, to);
  if (!check.ok) return { error: ROLE_ERRORS[check.reason] };

  // Only applies if nobody changed it meanwhile. Profiles' own policy never lets people change roles.
  const { data, error } = await db.from("profiles").update({ role: to }).eq("id", userId).eq("role", target.role).select("id");
  if (error || !data?.length) return { error: "Couldn't save. Refresh and try again." };
  console.info(`team: ${staff.id} changed ${userId} from ${target.role} to ${to}`);
  revalidatePath("/admin/settings");
  return { ok: to === "customer" ? "Staff access removed." : "Role saved." };
}

/** Add someone who already has a BeYours / Supabase account to the team. Owner only. */
export async function addTeamMember(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  const staff = await getStaff();
  if (staff?.role !== "owner") return { error: ROLE_ERRORS.notOwner };
  const email = String(formData.get("email") ?? "");
  const parsed = parseAddMemberForm({ email, role: String(formData.get("role") ?? "") });
  if (!parsed.ok) return { error: "Please fix the highlighted fields.", fields: parsed.fields, email };

  const userId = await findUserIdByEmail(parsed.email);
  if (!userId) {
    return { error: "No account uses this email yet. Create the user in Supabase first (step 1 above), then add them here.", email };
  }
  const db = createServiceClient();
  const { data: profile } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (profile && profile.role !== "customer") return { error: `They're already on the team (${profile.role}). Change their role in the list.`, email };

  const { error } = profile
    ? await db.from("profiles").update({ role: parsed.role }).eq("id", userId).eq("role", "customer")
    : await db.from("profiles").insert({ id: userId, role: parsed.role });
  if (error) return { error: "Couldn't add them. Try again.", email };
  console.info(`team: ${staff.id} added ${userId} as ${parsed.role}`);
  revalidatePath("/admin/settings");
  return { ok: `Added as ${parsed.role}. They log in at /admin/login with their email and password.` };
}
