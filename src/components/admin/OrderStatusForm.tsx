"use client";

import { useActionState } from "react";
import { changeOrderStatus } from "@/server/admin-orders";

const label = (s: string) => s.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase());

/**
 * Status dropdown for one order. `cancelWarning` (for paid online orders) is shown in a
 * confirm box before cancelling, because cancelling refunds the customer.
 */
export function OrderStatusForm({ orderId, options, cancelWarning }: { orderId: string; options: string[]; cancelWarning?: string }) {
  const [state, action, pending] = useActionState(changeOrderStatus, {});
  if (options.length === 0) return <span className="text-sm text-muted">—</span>;
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const to = new FormData(e.currentTarget).get("status");
        if (to === "cancelled" && cancelWarning && !window.confirm(cancelWarning)) e.preventDefault();
      }}
      className="flex flex-col gap-1"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <div className="flex gap-2">
        <select name="status" defaultValue="" required className="rounded-xl border-2 border-ink bg-paper px-2 py-1.5 text-sm" aria-label="Next status">
          <option value="" disabled>Move to…</option>
          {options.map((s) => (
            <option key={s} value={s}>{label(s)}</option>
          ))}
        </select>
        <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-brand-yellow px-3 text-sm font-extrabold disabled:opacity-50">
          {pending ? "…" : "Save"}
        </button>
      </div>
      {state.error && <p role="alert" className="text-xs font-bold text-brand-pink">{state.error}</p>}
    </form>
  );
}
