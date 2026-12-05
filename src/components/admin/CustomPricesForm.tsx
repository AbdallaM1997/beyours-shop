"use client";

import { useActionState } from "react";
import { piastersToEgp } from "@/lib/admin-products";
import { saveCustomPrices } from "@/server/admin-settings";

const input = "w-full rounded-xl border-2 border-ink bg-paper px-3 py-2 aria-[invalid=true]:border-brand-pink disabled:bg-mist";

/** Print prices for Studio designs (EGP). Only the owner can save. */
export function CustomPricesForm({
  printPrice,
  secondSidePrice,
  sleevePrice,
  canEdit,
}: {
  printPrice: number | null;
  secondSidePrice: number;
  sleevePrice: number | null;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(saveCustomPrices, {});
  const v = state.values;
  const err = (k: string) => state.fields?.[k];
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="printPrice" className="font-extrabold">Print price, one side (EGP)</label>
          <input
            key={`p${state.saved ? "s" : ""}${printPrice}`}
            id="printPrice"
            name="printPrice"
            inputMode="decimal"
            dir="ltr"
            disabled={!canEdit}
            defaultValue={v?.printPrice ?? (printPrice === null ? "" : piastersToEgp(printPrice))}
            placeholder="Empty = not on sale"
            aria-invalid={!!err("printPrice")}
            aria-describedby="printPriceHelp"
            className={input}
          />
          <span id="printPriceHelp" className="text-sm text-muted">Added to the blank tee price. Leave empty to stop selling custom tees.</span>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="secondSidePrice" className="font-extrabold">Extra for the second side (EGP)</label>
          <input
            key={`s${state.saved ? "s" : ""}${secondSidePrice}`}
            id="secondSidePrice"
            name="secondSidePrice"
            inputMode="decimal"
            dir="ltr"
            disabled={!canEdit}
            defaultValue={v?.secondSidePrice ?? piastersToEgp(secondSidePrice)}
            aria-invalid={!!err("secondSidePrice")}
            aria-describedby="secondSideHelp"
            className={input}
          />
          <span id="secondSideHelp" className="text-sm text-muted">When the design prints on the front and the back.</span>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="sleevePrice" className="font-extrabold">Each sleeve (EGP)</label>
          <input
            key={`l${state.saved ? "s" : ""}${sleevePrice}`}
            id="sleevePrice"
            name="sleevePrice"
            inputMode="decimal"
            dir="ltr"
            disabled={!canEdit}
            defaultValue={v?.sleevePrice ?? (sleevePrice === null ? "" : piastersToEgp(sleevePrice))}
            placeholder="Empty = no sleeve prints"
            aria-invalid={!!err("sleevePrice")}
            aria-describedby="sleeveHelp"
            className={input}
          />
          <span id="sleeveHelp" className="text-sm text-muted">Per printed sleeve (8 × 8 cm). A sleeves-only design pays the print price for its first sleeve. Empty stops sleeve prints.</span>
        </div>
      </div>
      {canEdit && (
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-brand-pink px-5 py-2 font-extrabold text-paper shadow-sticker disabled:opacity-50">
            {pending ? "Saving…" : "Save prices"}
          </button>
          {state.saved && <span role="status" className="font-bold text-brand-blue">Saved.</span>}
          {state.error && <span role="alert" className="font-bold text-brand-pink">{state.error}</span>}
        </div>
      )}
    </form>
  );
}
