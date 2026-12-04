import "server-only";
import { isStaffRole, type StaffRole } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/** Signed-in user for Server Components, or null (also when Supabase isn't configured). */
export async function getUser() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}

/** The signed-in staff member and their role, or null for customers / signed-out visitors. */
export async function getStaff(): Promise<{ id: string; email: string | undefined; role: StaffRole } | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  // RLS lets users read their own profile; the role column is what grants staff access.
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
  return isStaffRole(profile?.role) ? { id: auth.user.id, email: auth.user.email, role: profile.role } : null;
}
