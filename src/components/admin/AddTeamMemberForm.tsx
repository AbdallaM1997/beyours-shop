"use client";

import { useActionState } from "react";
import { addTeamMember } from "@/server/admin-settings";

const field = "rounded-xl border-2 border-ink bg-paper px-3 py-2 aria-[invalid=true]:border-brand-pink";

/** Give an existing account a staff role (owner only). */
export function AddTeamMemberForm() {
  const [state, action, pending] = useActionState(addTeamMember, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-1">
          <label htmlFor="memberEmail" className="font-extrabold">Email</label>
          <input
            key={state.ok ?? "form"}
            id="memberEmail"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="off"
            defaultValue={state.ok ? "" : state.email}
            aria-invalid={!!state.fields?.email}
            className={field}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="memberRole" className="font-extrabold">Role</label>
          <select id="memberRole" name="role" defaultValue="fulfilment" aria-invalid={!!state.fields?.role} className={field}>
            <option value="fulfilment">Fulfilment</option>
            <option value="designer">Designer</option>
            <option value="owner">Owner</option>
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-brand-pink px-5 py-2 font-extrabold text-paper shadow-sticker disabled:opacity-50">
          {pending ? "Adding…" : "Add to the team"}
        </button>
        {state.ok && <span role="status" className="font-bold text-brand-blue">{state.ok}</span>}
        {state.error && <span role="alert" className="font-bold text-brand-pink">{state.error}</span>}
      </div>
    </form>
  );
}
