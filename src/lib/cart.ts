import type { Localized } from "./products";
import type { CartLine as PriceLine, Piasters } from "./price";

/**
 * A line in the browser cart. Prices here are for display only:
 * the server recalculates everything from the database at checkout (M3).
 */
export type CartItem = {
  variantId: string;
  slug: string;
  name: Localized;
  size: string;
  color: string;
  unitPrice: Piasters;
  qty: number;
  /** Stock when added; caps the quantity stepper. */
  maxQty: number;
  /** Custom tee from the Studio: the saved design printed on the blank tee (variantId). */
  designId?: string;
  /** Print price on top of unitPrice, for display (the server re-prices at checkout). */
  customPrint?: Piasters;
  /** Small JPEG data URL of the design on the tee, for the cart (the stored preview is private). */
  preview?: string;
};

/** A line is one variant, or one design (two designs on the same blank tee are two lines). */
export const lineKey = (i: Pick<CartItem, "variantId" | "designId">) => i.designId ?? i.variantId;

export const MAX_QTY_PER_LINE = 10;

function clampQty(qty: number, maxQty: number) {
  const cap = Math.min(MAX_QTY_PER_LINE, Math.max(1, maxQty));
  return Math.min(cap, Math.max(1, Math.floor(qty)));
}

/** Add an item; merges with an existing line for the same variant (or the same design). */
export function addItem(items: CartItem[], item: CartItem): CartItem[] {
  if (item.maxQty < 1) return items;
  const key = lineKey(item);
  const existing = items.find((i) => lineKey(i) === key);
  if (!existing) return [...items, { ...item, qty: clampQty(item.qty, item.maxQty) }];
  return items.map((i) => (lineKey(i) === key ? { ...item, qty: clampQty(i.qty + item.qty, item.maxQty) } : i));
}

export function setQty(items: CartItem[], key: string, qty: number): CartItem[] {
  return items.map((i) => (lineKey(i) === key ? { ...i, qty: clampQty(qty, i.maxQty) } : i));
}

export function removeItem(items: CartItem[], key: string): CartItem[] {
  return items.filter((i) => lineKey(i) !== key);
}

/** Display total of a line: the tee, plus the print for custom designs. */
export function lineTotal(i: Pick<CartItem, "unitPrice" | "customPrint" | "qty">): Piasters {
  return (i.unitPrice + (i.customPrint ?? 0)) * i.qty;
}

export function itemCount(items: CartItem[]): number {
  return items.reduce((n, i) => n + i.qty, 0);
}

export function toPriceLines(items: CartItem[]): PriceLine[] {
  return items.map((i) => ({ unitPrice: i.unitPrice, qty: i.qty, customPrint: i.customPrint }));
}

/** Parse stored JSON defensively: drop anything that isn't a valid line. */
export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (i): i is CartItem =>
        typeof i === "object" &&
        i !== null &&
        typeof i.variantId === "string" &&
        typeof i.slug === "string" &&
        typeof i.name?.ar === "string" &&
        typeof i.name?.en === "string" &&
        typeof i.size === "string" &&
        typeof i.color === "string" &&
        Number.isInteger(i.unitPrice) &&
        i.unitPrice >= 0 &&
        Number.isInteger(i.qty) &&
        i.qty >= 1 &&
        Number.isInteger(i.maxQty) &&
        (i.designId === undefined || typeof i.designId === "string") &&
        (i.customPrint === undefined || (Number.isInteger(i.customPrint) && i.customPrint >= 0)) &&
        (i.preview === undefined || (typeof i.preview === "string" && i.preview.startsWith("data:image/jpeg;base64,"))),
    );
  } catch {
    return [];
  }
}
