"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { piastersToEgp } from "@/lib/admin-products";
import { CATEGORIES, TEE_COLORS } from "@/lib/products";
import { cn } from "@/lib/cn";
import { saveProduct } from "@/server/admin-products";
import type { AdminProduct } from "@/server/admin-catalog";

const input = "w-full rounded-xl border-2 border-ink bg-paper px-3 py-2 aria-[invalid=true]:border-brand-pink";
const help: Record<string, string> = {
  slug: "Lowercase letters, numbers and dashes, like thunder-kid-tee.",
  taken: "Another product already uses this address.",
  price: "Enter a price in EGP, like 450 or 449.50.",
  invalid: "Please check this field.",
  required: "Pick at least one colour.",
};

/** Create (no product) or edit product details. */
export function ProductForm({ product, canEdit }: { product?: AdminProduct; canEdit: boolean }) {
  const [state, action, pending] = useActionState(saveProduct, {});
  const err = (name: string) => state.fields?.[name];
  // After a failed save, refill with what was typed; otherwise show the saved product.
  const v = state.values;
  // Selects keep their first default after React resets the form, so they're keyed by value below.
  const val = (name: keyof AdminProduct, fallback = "") => v?.[name] ?? (product?.[name] as string | null | undefined) ?? fallback;
  const checked = (name: "is_active" | "is_customizable", fallback: boolean) => (v ? v[name] === "on" : (product?.[name] ?? fallback));

  const field = (name: string, label: string, el: React.ReactNode, hint?: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="font-extrabold">{label}</label>
      {el}
      {err(name) ? <p className="text-sm font-bold text-brand-pink">{help[err(name)!] ?? help.invalid}</p> : hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );

  return (
    <form action={action} className="flex flex-col gap-4 rounded-2xl border-2 border-line bg-paper p-5">
      {product && <input type="hidden" name="id" value={product.id} />}
      <fieldset disabled={!canEdit} className="grid gap-4 md:grid-cols-2">
        {field("name_en", "Name (English)", <input id="name_en" name="name_en" defaultValue={val("name_en")} required aria-invalid={!!err("name_en")} className={input} />)}
        {field("name_ar", "Name (Arabic)", <input id="name_ar" name="name_ar" dir="rtl" defaultValue={val("name_ar")} required aria-invalid={!!err("name_ar")} className={input} />)}
        {field(
          "slug",
          "Web address",
          <input id="slug" name="slug" dir="ltr" defaultValue={val("slug")} readOnly={!!product} required aria-invalid={!!err("slug")} className={cn(input, product && "bg-mist text-muted")} />,
          product ? "Fixed after creating, so shared links keep working." : "Shown as /product/your-address. Can't be changed later.",
        )}
        {field(
          "price",
          "Price (EGP)",
          <input id="price" name="price" inputMode="decimal" dir="ltr" defaultValue={v?.price ?? (product ? piastersToEgp(product.base_price) : "")} required aria-invalid={!!err("price")} className={input} />,
        )}
        {field(
          "category",
          "Category",
          <select key={val("category", "unisex")} id="category" name="category" defaultValue={val("category", "unisex")} className={input}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
          </select>,
          "Unisex shows under both Boys and Girls.",
        )}
        {field(
          "display_color",
          "Card colour",
          <select key={val("display_color", "white")} id="display_color" name="display_color" defaultValue={val("display_color", "white")} className={input}>
            {TEE_COLORS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
          </select>,
          "Tee colour shown on the shop card.",
        )}
        {field("description_en", "Description (English)", <textarea id="description_en" name="description_en" rows={3} defaultValue={val("description_en")} className={input} />)}
        {field("description_ar", "Description (Arabic)", <textarea id="description_ar" name="description_ar" dir="rtl" rows={3} defaultValue={val("description_ar")} className={input} />)}

        {!product && (
          <div className="flex flex-col gap-1 md:col-span-2">
            <span className="font-extrabold">Colours to stock</span>
            <div className="flex flex-wrap gap-3">
              {TEE_COLORS.map((c) => (
                <label key={c} className="flex items-center gap-1.5 rounded-full border-2 border-ink px-3 py-1">
                  <input type="checkbox" name="colors" value={c} defaultChecked={v ? (v.colors ?? "").split(",").includes(c) : c === "white"} /> {c}
                </label>
              ))}
            </div>
            <p className={cn("text-sm", err("colors") ? "font-bold text-brand-pink" : "text-muted")}>
              {err("colors") ? help.required : "Every age size is added for each colour, with stock 0. Set the numbers after saving."}
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-5 md:col-span-2">
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" name="is_active" defaultChecked={checked("is_active", false)} className="size-5" /> Show in the shop
          </label>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" name="is_customizable" defaultChecked={checked("is_customizable", true)} className="size-5" /> Can be customised in the Design Studio
          </label>
        </div>
      </fieldset>

      {state.error && <p role="alert" className="font-bold text-brand-pink">{state.error}</p>}
      {state.saved && <p role="status" className="font-bold text-brand-blue">Saved.</p>}
      {canEdit ? (
        <Button type="submit" disabled={pending} className="self-start">{pending ? "Saving…" : product ? "Save changes" : "Create product"}</Button>
      ) : (
        <p className="text-sm text-muted">Only the owner can change product details.</p>
      )}
    </form>
  );
}
