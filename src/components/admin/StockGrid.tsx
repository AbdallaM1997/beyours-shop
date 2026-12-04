"use client";

import { useActionState } from "react";
import { AGE_SIZES, TEE_COLORS } from "@/lib/products";
import { addColor, saveStock } from "@/server/admin-products";
import type { AdminVariant } from "@/server/admin-catalog";

/** Sizes × colours table of stock numbers for one product. */
export function StockGrid({ productId, variants, canEdit, canAddColor }: { productId: string; variants: AdminVariant[]; canEdit: boolean; canAddColor: boolean }) {
  const [state, action, pending] = useActionState(saveStock, {});
  const [colorState, colorAction, adding] = useActionState(addColor, {});
  const colors = TEE_COLORS.filter((c) => variants.some((v) => v.color === c));
  const extra = [...new Set(variants.map((v) => v.color))].filter((c) => !(TEE_COLORS as readonly string[]).includes(c));
  const allColors = [...colors, ...extra];
  const unused = TEE_COLORS.filter((c) => !colors.includes(c));
  const find = (size: string, color: string) => variants.find((v) => v.age_size === size && v.color === color);
  const total = variants.reduce((n, v) => n + v.stock, 0);

  return (
    <section className="flex flex-col gap-4 rounded-2xl border-2 border-line bg-paper p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">Stock</h2>
        <span className="font-bold text-muted">{total} in stock</span>
      </div>
      {allColors.length === 0 ? (
        <p className="text-muted">No colours yet. Add one below.</p>
      ) : (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="productId" value={productId} />
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr>
                  <th scope="col" className="px-2 py-1 text-start">Age</th>
                  {allColors.map((c) => <th key={c} scope="col" className="px-2 py-1 text-start capitalize">{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {AGE_SIZES.map((s) => (
                  <tr key={s}>
                    <th scope="row" className="px-2 py-1 text-start whitespace-nowrap">{s} yrs</th>
                    {allColors.map((c) => {
                      const v = find(s, c);
                      return (
                        <td key={c} className="px-2 py-1">
                          {v ? (
                            <input
                              name={`stock:${v.id}`}
                              type="number"
                              min={0}
                              max={10000}
                              step={1}
                              defaultValue={v.stock}
                              disabled={!canEdit}
                              aria-label={`${s} ${c} stock`}
                              title={v.sku}
                              className={`w-20 rounded-lg border-2 border-ink px-2 py-1 ${v.stock === 0 ? "bg-mist" : "bg-paper"}`}
                            />
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.error && <p role="alert" className="font-bold text-brand-pink">{state.error}</p>}
          {state.saved !== undefined && !state.error && <p role="status" className="font-bold text-brand-blue">Stock saved.</p>}
          {canEdit && (
            <button type="submit" disabled={pending} className="self-start rounded-full border-2 border-ink bg-brand-yellow px-5 py-2 font-extrabold disabled:opacity-50">
              {pending ? "Saving…" : "Save stock"}
            </button>
          )}
        </form>
      )}

      {canAddColor && unused.length > 0 && (
        <form action={colorAction} className="flex flex-wrap items-center gap-2 border-t-2 border-line pt-4">
          <input type="hidden" name="productId" value={productId} />
          <label htmlFor="add-color" className="font-bold">Add a colour</label>
          <select id="add-color" name="color" className="rounded-xl border-2 border-ink px-2 py-1.5 capitalize">
            {unused.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="submit" disabled={adding} className="rounded-full border-2 border-ink bg-paper px-4 py-1.5 font-extrabold disabled:opacity-50">
            {adding ? "Adding…" : "Add"}
          </button>
          {colorState.error && <p role="alert" className="w-full font-bold text-brand-pink">{colorState.error}</p>}
        </form>
      )}
    </section>
  );
}
