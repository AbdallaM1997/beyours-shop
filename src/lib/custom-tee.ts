import type { Piasters } from "./price";

/** Print prices from shop_settings (owner sets them in Admin → Settings). */
export type PrintPrices = { printPrice: Piasters | null; secondSidePrice: Piasters };

/** Price of printing a design on `sides` sides, or null when custom tees aren't on sale (no print price yet). */
export function customPrintPrice(sides: number, prices: PrintPrices): Piasters | null {
  if (prices.printPrice === null || sides < 1) return null;
  return prices.printPrice + (sides >= 2 ? prices.secondSidePrice : 0);
}
