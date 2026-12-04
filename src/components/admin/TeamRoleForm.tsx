"use client";

import { useActionState } from "react";
import type { StaffRole } from "@/lib/auth";
import { changeStaffRole } from "@/server/admin-settings";

const OPTIONS = [
  { value: "owner", label: "Owner" },
  { value: "fulfilment", label: "Fulfilment" },
  { value: "designer", label: "Designer" },
  { value: "customer", label: "Remove from team" },
] as const;

/** Change one team member's role (owner only, never their own). */
export function TeamRoleForm({ userId, email, role }: { userId: string; email: string; role: StaffRole }) {
  const [state, action, pending] = useActionState(changeStaffRole, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const to = new FormData(e.currentTarget).get("role");
        if (to === "customer" && !confirm(`Remove ${email} from the team? They won't be able to open the admin any more.`)) e.preventDefault();
        if (to === "owner" && !confirm(`Make ${email} an owner? Owners can change prices, refund and manage the team.`)) e.preventDefault();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <input type="hidden" name="userId" value={userId} />
      <label className="sr-only" htmlFor={`role-${userId}`}>Role for {email}</label>
      <select id={`role-${userId}`} name="role" defaultValue={role} className="rounded-full border-2 border-ink bg-paper px-3 py-1.5 font-bold">
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-paper px-4 py-1.5 font-extrabold disabled:opacity-50">
        {pending ? "Saving…" : "Save"}
      </button>
      {state.ok && <span role="status" className="text-sm font-bold text-brand-blue">{state.ok}</span>}
      {state.error && <span role="alert" className="text-sm font-bold text-brand-pink">{state.error}</span>}
    </form>
  );
}
