import "server-only";
import {
  LOW_STOCK,
  lowStock,
  OVERVIEW_DAYS,
  summarizeAi,
  summarizeSales,
  WORK_STATUSES,
  type AiUsage,
  type SalesSummary,
  type StockRow,
  type WorkStatus,
} from "@/lib/admin-overview";
import type { OrderStatus } from "@/lib/order-status";
import type { Piasters } from "@/lib/price";
import { createServiceClient } from "@/lib/supabase/server";

export type RecentOrder = {
  id: string;
  number: number;
  status: OrderStatus;
  total: Piasters;
  createdAt: string;
  customerName: string;
  paymentMethod: "cod" | "card" | "wallet";
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
};

export type Overview = {
  sales: SalesSummary;
  /** Orders in each status the team still works on (all time). */
  work: Record<WorkStatus, number>;
  recent: RecentOrder[];
  lowStock: StockRow[];
  /** Every low size × colour, also those not listed. */
  lowStockCount: number;
  ai: AiUsage;
};

// A day more than the period, so the first day is whole in Cairo time; the helpers cut it to shop days.
const since = (now: Date) => new Date(now.getTime() - (OVERVIEW_DAYS + 1) * 86_400_000).toISOString();

/** Everything on the admin Overview. Staff only (checked by the admin layout). Null without the database. */
export async function getOverview(now: Date = new Date()): Promise<Overview | null> {
  if (!process.env.SUPABASE_SECRET_KEY) return null;
  const db = createServiceClient();
  const from = since(now);

  const [orders, recent, stock, generations, ...counts] = await Promise.all([
    db.from("orders").select("status, payment_method, payment_status, total, created_at").gte("created_at", from).limit(10_000),
    db
      .from("orders")
      .select("id, number, status, total, created_at, customer_name, payment_method, payment_status")
      .order("created_at", { ascending: false })
      .limit(6),
    db
      .from("product_variants")
      .select("age_size, color, stock, product:products!inner(id, name_en, is_blank, is_active)", { count: "exact" })
      .eq("product.is_active", true)
      .lte("stock", LOW_STOCK)
      .order("stock")
      .limit(200),
    db.from("generations").select("created_at, cost_usd, images, blocked").gte("created_at", from).limit(20_000),
    ...WORK_STATUSES.map((s) => db.from("orders").select("id", { count: "exact", head: true }).eq("status", s)),
  ]);
  for (const r of [orders, recent, stock, generations, ...counts]) if (r.error) console.error("getOverview", r.error.message);

  type ProductRef = { id: string; name_en: string; is_blank: boolean };
  const stockRows: StockRow[] = (stock.data ?? []).map((v) => {
    const p = v.product as unknown as ProductRef;
    return { productId: p.id, product: p.is_blank ? `${p.name_en} (Studio blank)` : p.name_en, size: v.age_size, color: v.color, stock: v.stock };
  });

  return {
    sales: summarizeSales(
      (orders.data ?? []).map((o) => ({ status: o.status, paymentMethod: o.payment_method, paymentStatus: o.payment_status, total: o.total, createdAt: o.created_at })),
      now,
    ),
    work: Object.fromEntries(WORK_STATUSES.map((s, i) => [s, counts[i].count ?? 0])) as Record<WorkStatus, number>,
    recent: (recent.data ?? []).map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      total: o.total,
      createdAt: o.created_at,
      customerName: o.customer_name,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
    })),
    lowStock: lowStock(stockRows),
    lowStockCount: stock.count ?? stockRows.length,
    ai: summarizeAi(
      (generations.data ?? []).map((g) => ({ createdAt: g.created_at, costUsd: Number(g.cost_usd), images: g.images ?? 0, blocked: g.blocked })),
      now,
    ),
  };
}
