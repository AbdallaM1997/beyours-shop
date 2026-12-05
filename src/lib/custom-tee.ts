import type { Piasters } from "./price";
import { isSleeve, type StudioSide } from "./studio";

/**
 * Print prices from shop_settings (owner sets them in Admin → Settings). `sleevePrice` null means
 * sleeve prints aren't on sale yet.
 */
export type PrintPrices = { printPrice: Piasters | null; secondSidePrice: Piasters; sleevePrice: Piasters | null };

/**
 * Price of printing a design on the given areas, or null when it can't be sold: custom tees aren't
 * on sale (no print price), nothing prints, or it prints on a sleeve and sleeves have no price yet.
 *
 * The print price covers the first area; front and back together add the second-side extra; each
 * sleeve adds the sleeve price. A sleeves-only design pays the print price for its first sleeve.
 */
export function customPrintPrice(sides: readonly StudioSide[], prices: PrintPrices): Piasters | null {
  const areas = new Set(sides);
  const sleeves = [...areas].filter(isSleeve).length;
  const body = areas.size - sleeves;
  if (prices.printPrice === null || areas.size === 0) return null;
  if (sleeves > 0 && prices.sleevePrice === null) return null;
  const sleevePrice = prices.sleevePrice ?? 0;
  return prices.printPrice + (body >= 2 ? prices.secondSidePrice : 0) + sleevePrice * (body === 0 ? sleeves - 1 : sleeves);
}
