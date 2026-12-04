import { redirect } from "next/navigation";
import { StaffLoginForm } from "@/components/auth/StaffLoginForm";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getStaff } from "@/server/session";

export default async function StaffLoginPage() {
  if (await getStaff()) redirect("/admin");
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6 px-4 py-16">
      <div>
        <p className="font-display text-sm font-bold uppercase tracking-wide text-brand-pink">BeYours Admin</p>
        <h1 className="font-display text-4xl font-bold">Staff login</h1>
      </div>
      {isSupabaseConfigured() ? (
        <StaffLoginForm />
      ) : (
        <p className="rounded-2xl border-2 border-line bg-paper px-4 py-3 font-bold text-muted">Supabase isn’t configured.</p>
      )}
      <p className="text-sm text-muted">Staff accounts are created by the owner. Ask them if you need access.</p>
    </div>
  );
}
