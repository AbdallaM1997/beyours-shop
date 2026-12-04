"use client";

import { useActionState } from "react";
import { saveStaffNote } from "@/server/admin-orders";

/** Internal note on an order, for the team only. */
export function StaffNoteForm({ orderId, note }: { orderId: string; note: string | null }) {
  const [state, action, pending] = useActionState(saveStaffNote, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      <label htmlFor="note" className="font-extrabold">Team note</label>
      <textarea
        // Remount after each save so the box shows what was saved (React clears forms after actions).
        key={state.note ?? note ?? ""}
        id="note"
        name="note"
        rows={3}
        maxLength={2000}
        defaultValue={state.note ?? note ?? ""}
        placeholder="Only staff see this. E.g. “Called, confirmed for Thursday.”"
        className="rounded-xl border-2 border-ink bg-paper px-3 py-2"
      />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-brand-yellow px-4 py-1.5 font-extrabold disabled:opacity-50">
          {pending ? "Saving…" : "Save note"}
        </button>
        {state.saved && <span role="status" className="font-bold text-brand-blue">Saved.</span>}
        {state.error && <span role="alert" className="font-bold text-brand-pink">{state.error}</span>}
      </div>
    </form>
  );
}
