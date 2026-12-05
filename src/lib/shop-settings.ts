import { egpToPiasters } from "./admin-products";
import type { PrintPrices } from "./custom-tee";

export type PricesFormResult = { ok: true; prices: PrintPrices } | { ok: false; fields: Record<string, string> };

/**
 * The custom print prices form (EGP). An empty print price takes custom tees off sale; an empty
 * second-side price means printing the back costs nothing extra; an empty sleeve price takes
 * sleeve prints off sale (0 makes them free).
 */
export function parsePrintPricesForm(form: { printPrice?: string; secondSidePrice?: string; sleevePrice?: string }): PricesFormResult {
  const fields: Record<string, string> = {};
  const print = (form.printPrice ?? "").trim();
  const second = (form.secondSidePrice ?? "").trim();
  const sleeve = (form.sleevePrice ?? "").trim();
  const printPrice = print === "" ? null : egpToPiasters(print);
  const secondSidePrice = second === "" ? 0 : egpToPiasters(second);
  const sleevePrice = sleeve === "" ? null : egpToPiasters(sleeve);
  if (print !== "" && (printPrice === null || printPrice <= 0)) fields.printPrice = "price";
  if (secondSidePrice === null) fields.secondSidePrice = "price";
  if (sleeve !== "" && sleevePrice === null) fields.sleevePrice = "price";
  if (Object.keys(fields).length) return { ok: false, fields };
  return { ok: true, prices: { printPrice, secondSidePrice: secondSidePrice!, sleevePrice } };
}
