"use server";

import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "./session";

/** Customer log out: back to the storefront home in their language. */
export async function signOut(formData: FormData) {
  const locale = formData.get("locale") === "en" ? "en" : "ar";
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect(`/${locale}`);
}

export type StaffLoginState = { error?: "invalid" | "notStaff" | "rateLimited" | "generic"; email?: string } | undefined;

/** Staff email + password login for /admin. Signs out again if the account isn't staff. */
export async function staffSignIn(_prev: StaffLoginState, formData: FormData): Promise<StaffLoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password || !isSupabaseConfigured()) return { error: "invalid", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.status === 429 ? "rateLimited" : error.code === "invalid_credentials" ? "invalid" : "generic", email };

  if (!(await getStaff())) {
    await supabase.auth.signOut();
    return { error: "notStaff", email };
  }
  redirect("/admin");
}

export async function staffSignOut() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/admin/login");
}
