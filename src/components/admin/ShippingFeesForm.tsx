"use client";

import { useActionState } from "react";
import { feeInputValue } from "@/lib/admin-settings";
import { saveShippingFees } from "@/server/admin-settings";

export type ZoneView = { id: number; governorate: { en: string; ar: string }; fee: number; days: string };

const input = "w-full rounded-xl border-2 border-ink bg-paper px-2.5 py-1.5 aria-[invalid=true]:border-brand-pink disabled:bg-mist";

/** Delivery fee (EGP) and time (days) per governorate. Only the owner can save. */
export function ShippingFeesForm({ zones, freeFrom, canEdit }: { zones: ZoneView[]; freeFrom: number | null; canEdit: boolean }) {
  const [state, action, pending] = useActionState(saveShippingFees, {});
  const bad = (name: string) => !!state.fields?.[name];
  const value = (name: string, fallback: string) => state.values?.[name] ?? fallback;
  // New keys after a save so the inputs show what the database now holds.
  const version = state.saved ?? "";

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="freeFrom" className="font-extrabold">Free delivery from (EGP)</label>
        <input
          key={`free-${version}`}
          id="freeFrom"
          name="freeFrom"
          inputMode="decimal"
          dir="ltr"
          disabled={!canEdit}
          defaultValue={value("freeFrom", freeFrom === null ? "" : feeInputValue(freeFrom))}
          placeholder="Empty = no free delivery"
          aria-invalid={bad("freeFrom")}
          aria-describedby="freeFromHelp"
          className={`${input} max-w-60`}
        />
        <span id="freeFromHelp" className="text-sm text-muted">Orders of this subtotal or more pay no delivery fee, in every governorate.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-start">
              <th scope="col" className="px-1.5 py-1 text-start">Governorate</th>
              <th scope="col" className="w-24 px-1.5 py-1 text-start">Fee (EGP)</th>
              <th scope="col" className="w-24 px-1.5 py-1 text-start">Days</th>
            </tr>
          </thead>
          <tbody>
            {zones.map((z) => (
              <tr key={z.id} className="border-t-2 border-line">
                <th scope="row" className="px-1.5 py-1.5 text-start font-bold">
                  {z.governorate.en}
                  <span lang="ar" className="block font-normal text-muted">{z.governorate.ar}</span>
                </th>
                <td className="px-1.5 py-1.5">
                  <input
                    key={`f${z.id}-${version}`}
                    name={`fee:${z.id}`}
                    aria-label={`${z.governorate.en} fee in EGP`}
                    inputMode="decimal"
                    dir="ltr"
                    disabled={!canEdit}
                    defaultValue={value(`fee:${z.id}`, feeInputValue(z.fee))}
                    aria-invalid={bad(`fee:${z.id}`)}
                    className={input}
                  />
                </td>
                <td className="px-1.5 py-1.5">
                  <input
                    key={`d${z.id}-${version}`}
                    name={`days:${z.id}`}
                    aria-label={`${z.governorate.en} delivery days`}
                    dir="ltr"
                    disabled={!canEdit}
                    defaultValue={value(`days:${z.id}`, z.days)}
                    aria-invalid={bad(`days:${z.id}`)}
                    className={input}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">Fee 0 = free delivery. Days as a range like 2-4, or one number.</p>
      {canEdit && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 bg-paper py-2">
          <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-brand-pink px-5 py-2 font-extrabold text-paper shadow-sticker disabled:opacity-50">
            {pending ? "Saving…" : "Save delivery fees"}
          </button>
          {state.saved !== undefined && (
            <span role="status" className="font-bold text-brand-blue">
              Saved.
            </span>
          )}
          {state.error && <span role="alert" className="font-bold text-brand-pink">{state.error}</span>}
        </div>
      )}
    </form>
  );
}
