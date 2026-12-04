"use client";

import { useActionState } from "react";
import { refundOrderPayment } from "@/server/admin-orders";

/** Full refund through Paymob, after a confirm box. Owner only (checked again on the server). */
export function RefundButton({ orderId, amount }: { orderId: string; amount: string }) {
  const [state, action, pending] = useActionState(refundOrderPayment, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Refund ${amount} to the customer through Paymob? This can't be undone.`)) e.preventDefault();
      }}
      className="flex flex-col gap-1"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <button type="submit" disabled={pending} className="self-start rounded-full border-2 border-ink bg-paper px-4 py-1.5 font-extrabold disabled:opacity-50">
        {pending ? "Refunding…" : `Refund ${amount}`}
      </button>
      {state.error && <p role="alert" className="text-sm font-bold text-brand-pink">{state.error}</p>}
    </form>
  );
}
