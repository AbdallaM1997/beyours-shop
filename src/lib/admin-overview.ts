/**
 * Numbers for the admin Overview: sales by day (Cairo time), the orders waiting on the team and
 * low stock. Pure so it can be tested; the loading is in src/server/admin-overview.ts.
 */
import type { OrderStatus } from "./order-status";
import type { Piasters } from "./price";

export const SHOP_TIME_ZONE = "Africa/Cairo";

/** Days in the sales chart, and the longest period the Overview reads. */
export const CHART_DAYS = 14;
export const OVERVIEW_DAYS = 30;

/** A size × colour at or under this many tees shows in "Low stock". */
export const LOW_STOCK = 3;

/** Statuses the team still has to act on, in the order they happen. */
export const WORK_STATUSES = ["new", "design_check", "printing", "ready", "shipped"] as const satisfies readonly OrderStatus[];
export type WorkStatus = (typeof WORK_STATUSES)[number];

export type OverviewOrder = {
  status: OrderStatus;
  paymentMethod: "cod" | "card" | "wallet";
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  total: Piasters;
  createdAt: string;
};

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The shop's calendar day for a moment, as "YYYY-MM-DD" (Cairo time, summer time included). */
export function shopDay(at: Date | string): string {
  return dayFormat.format(typeof at === "string" ? new Date(at) : at);
}

/** The last `n` shop days ending today, oldest first. Calendar arithmetic, so a 23-hour day can't skip a date. */
export function lastDays(now: Date, n: number): string[] {
  const [y, m, d] = shopDay(now).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10));
}

/**
 * Whether an order counts as a sale: not cancelled or returned, and its money is (or will be)
 * collected. Cash on delivery counts when placed; card / wallet only once paid.
 */
export function countsAsSale(o: Pick<OverviewOrder, "status" | "paymentMethod" | "paymentStatus">): boolean {
  if (o.status === "cancelled" || o.status === "returned") return false;
  return o.paymentMethod === "cod" ? o.paymentStatus !== "refunded" : o.paymentStatus === "paid";
}

export type SalesTotal = { orders: number; sales: Piasters };
export type SalesSummary = {
  today: SalesTotal;
  week: SalesTotal;
  month: SalesTotal;
  /** Average sale over the month; 0 with no sales. */
  averageOrder: Piasters;
  /** One entry per day for the chart, oldest first. */
  daily: (SalesTotal & { day: string })[];
  /** Online orders placed but not paid yet (they may still be paid, or be abandoned). */
  awaitingPayment: number;
};

/** Sales for today, the last 7 and the last 30 days (today included), and per day for the chart. */
export function summarizeSales(orders: OverviewOrder[], now: Date): SalesSummary {
  const month = lastDays(now, OVERVIEW_DAYS);
  const byDay = new Map(month.map((day) => [day, { orders: 0, sales: 0 }]));
  let awaitingPayment = 0;

  for (const o of orders) {
    const slot = byDay.get(shopDay(o.createdAt));
    if (!slot) continue;
    if (countsAsSale(o)) {
      slot.orders += 1;
      slot.sales += o.total;
    } else if (o.paymentMethod !== "cod" && o.paymentStatus === "pending" && o.status === "new") {
      awaitingPayment += 1;
    }
  }

  const total = (days: string[]) =>
    days.reduce<SalesTotal>((t, day) => {
      const s = byDay.get(day)!;
      return { orders: t.orders + s.orders, sales: t.sales + s.sales };
    }, { orders: 0, sales: 0 });

  const monthTotal = total(month);
  return {
    today: total(month.slice(-1)),
    week: total(month.slice(-7)),
    month: monthTotal,
    averageOrder: monthTotal.orders ? Math.round(monthTotal.sales / monthTotal.orders) : 0,
    daily: month.slice(-CHART_DAYS).map((day) => ({ day, ...byDay.get(day)! })),
    awaitingPayment,
  };
}

/** Bar heights for the chart as a share of the best day (0–1); all zero when nothing sold. */
export function barShares(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? v / max : 0));
}

export type StockRow = { productId: string; product: string; size: string; color: string; stock: number };

/** Sizes × colours running out, emptiest first, then by product, size and colour. */
export function lowStock(rows: StockRow[], limit = 12): StockRow[] {
  return rows
    .filter((r) => r.stock <= LOW_STOCK)
    .sort((a, b) => a.stock - b.stock || a.product.localeCompare(b.product) || a.size.localeCompare(b.size, "en", { numeric: true }) || a.color.localeCompare(b.color))
    .slice(0, limit);
}

export type GenerationRow = { createdAt: string; costUsd: number; images: number; blocked: boolean };
export type AiUsage = { today: { requests: number; blocked: number; images: number; costUsd: number }; monthCostUsd: number };

/** Design Studio AI use today and its cost over the last 30 days (failed or blocked requests can still cost). */
export function summarizeAi(rows: GenerationRow[], now: Date): AiUsage {
  const month = new Set(lastDays(now, OVERVIEW_DAYS));
  const today = shopDay(now);
  const out: AiUsage = { today: { requests: 0, blocked: 0, images: 0, costUsd: 0 }, monthCostUsd: 0 };
  for (const r of rows) {
    const day = shopDay(r.createdAt);
    if (!month.has(day)) continue;
    out.monthCostUsd += r.costUsd;
    if (day !== today) continue;
    out.today.requests += 1;
    out.today.images += r.images;
    out.today.costUsd += r.costUsd;
    if (r.blocked) out.today.blocked += 1;
  }
  return out;
}
