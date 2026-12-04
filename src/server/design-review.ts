import "server-only";
import { PRINT_BUCKET, UPLOADS_BUCKET, type DesignScene } from "@/lib/design";
import { activeOrders, layerReport, printFileName, type DesignStatus, type LayerInfo, type QueueTab } from "@/lib/design-review";
import type { OrderStatus, PaymentStatus } from "@/lib/order-status";
import type { PaymentMethod } from "@/lib/checkout";
import { STUDIO_SIDES, type StudioSide } from "@/lib/studio";
import { createServiceClient } from "@/lib/supabase/server";

/** Signed links on the review pages last 30 minutes; print files are only fetched when opened. */
const SIGNED_SECONDS = 30 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DesignOrder = {
  id: string;
  number: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  customerName: string;
  phone: string;
  createdAt: string;
  /** Tees of this design on the order. */
  qty: number;
};

type OrderRow = {
  id: string;
  number: number;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  customer_name: string;
  phone: string;
  created_at: string;
};
type ItemRow = { qty: number; order: OrderRow | OrderRow[] | null };

/** The orders a design is on (one row per order, with its tee count), oldest first. */
function ordersOf(items: ItemRow[]): DesignOrder[] {
  const byId = new Map<string, DesignOrder>();
  for (const i of items) {
    const o = Array.isArray(i.order) ? i.order[0] : i.order;
    if (!o) continue;
    const seen = byId.get(o.id);
    if (seen) {
      seen.qty += i.qty;
      continue;
    }
    byId.set(o.id, {
      id: o.id,
      number: o.number,
      status: o.status,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      customerName: o.customer_name,
      phone: o.phone,
      createdAt: o.created_at,
      qty: i.qty,
    });
  }
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const ORDER_FIELDS = "id, number, status, payment_method, payment_status, customer_name, phone, created_at";

export type QueueItem = {
  id: string;
  status: DesignStatus;
  color: string;
  size: string;
  sides: StudioSide[];
  previewUrl: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  orders: DesignOrder[];
};

/**
 * Ordered designs for Admin → Custom designs. "To check" lists the oldest first and skips designs
 * whose orders were all cancelled; decided tabs list the latest decisions first. Staff only
 * (checked by the admin layout).
 */
export async function listDesignQueue(tab: QueueTab, limit = 60): Promise<{ items: QueueItem[]; counts: Record<QueueTab, number> }> {
  const empty = { items: [], counts: { design_check: 0, approved: 0, rejected: 0 } };
  if (!process.env.SUPABASE_SECRET_KEY) return empty;
  const db = createServiceClient();

  let q = db
    .from("designs")
    .select(`id, status, color, size, print_paths, preview_path, created_at, reviewed_at, review_note, order_items(qty, order:orders(${ORDER_FIELDS}))`)
    .eq("status", tab)
    .limit(limit);
  q = tab === "design_check" ? q.order("created_at", { ascending: true }) : q.order("reviewed_at", { ascending: false, nullsFirst: false });

  const count = (s: QueueTab) => db.from("designs").select("id", { count: "exact", head: true }).eq("status", s);
  const [{ data: rows, error }, ...counted] = await Promise.all([q, count("design_check"), count("approved"), count("rejected")]);
  if (error) console.error("listDesignQueue", error.message);

  const items = (rows ?? [])
    .map((r) => ({ r, orders: ordersOf(r.order_items as ItemRow[]) }))
    .filter(({ orders }) => tab !== "design_check" || activeOrders(orders).length > 0);
  const paths = items.map(({ r }) => r.preview_path).filter((p): p is string => !!p);
  const { data: signed } = paths.length ? await db.storage.from(UPLOADS_BUCKET).createSignedUrls(paths, SIGNED_SECONDS) : { data: [] };

  return {
    counts: { design_check: counted[0].count ?? 0, approved: counted[1].count ?? 0, rejected: counted[2].count ?? 0 },
    items: items.map(({ r, orders }) => ({
      id: r.id,
      status: r.status,
      color: r.color,
      size: r.size,
      sides: STUDIO_SIDES.filter((s) => !!(r.print_paths as Record<string, string>)?.[s]),
      previewUrl: signed?.find((s) => s.path === r.preview_path)?.signedUrl ?? null,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
      reviewNote: r.review_note,
      orders,
    })),
  };
}

export type PrintFile = { side: StudioSide; viewUrl: string | null; downloadUrl: string | null; fileName: string };

export type DesignForReview = QueueItem & {
  savedAt: string | null;
  reviewedBy: string | null;
  printFiles: PrintFile[];
  layers: LayerInfo[];
  /** Layer pictures as uploaded (AI art, photos, stickers), for a closer look. */
  assetUrls: string[];
};

/** One design with signed links to its print files, preview and layer pictures. Staff only (checked by the caller). */
export async function getDesignForReview(id: string): Promise<DesignForReview | null> {
  if (!UUID.test(id) || !process.env.SUPABASE_SECRET_KEY) return null;
  const db = createServiceClient();
  const { data: r, error } = await db
    .from("designs")
    .select(
      `id, status, color, size, canvas_json, print_paths, preview_path, asset_paths, created_at, saved_at, reviewed_at, reviewed_by, review_note, order_items(qty, order:orders(${ORDER_FIELDS}))`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) console.error("getDesignForReview", error.message);
  if (!r) return null;

  const orders = ordersOf(r.order_items as ItemRow[]);
  const numbers = activeOrders(orders).map((o) => o.number);
  const printPaths = (r.print_paths ?? {}) as Partial<Record<StudioSide, string>>;
  const sides = STUDIO_SIDES.filter((s) => !!printPaths[s]);
  const assets: string[] = r.asset_paths ?? [];
  const uploads = r.preview_path ? [r.preview_path, ...assets] : assets;

  const [printFiles, { data: signedUploads }, reviewer] = await Promise.all([
    Promise.all(
      sides.map(async (side): Promise<PrintFile> => {
        const path = printPaths[side]!;
        const fileName = printFileName(side, numbers, r.id);
        const bucket = db.storage.from(PRINT_BUCKET);
        const [view, download] = await Promise.all([
          bucket.createSignedUrl(path, SIGNED_SECONDS),
          bucket.createSignedUrl(path, SIGNED_SECONDS, { download: fileName }),
        ]);
        return { side, fileName, viewUrl: view.data?.signedUrl ?? null, downloadUrl: download.data?.signedUrl ?? null };
      }),
    ),
    uploads.length ? db.storage.from(UPLOADS_BUCKET).createSignedUrls(uploads, SIGNED_SECONDS) : Promise.resolve({ data: [] }),
    r.reviewed_by ? db.auth.admin.getUserById(r.reviewed_by) : Promise.resolve(null),
  ]);
  const url = (p: string) => signedUploads?.find((s) => s.path === p)?.signedUrl ?? null;

  return {
    id: r.id,
    status: r.status,
    color: r.color,
    size: r.size,
    sides,
    previewUrl: r.preview_path ? url(r.preview_path) : null,
    createdAt: r.created_at,
    savedAt: r.saved_at,
    reviewedAt: r.reviewed_at,
    reviewedBy: reviewer ? (reviewer.data.user?.email ?? "staff") : null,
    reviewNote: r.review_note,
    orders,
    printFiles,
    layers: layerReport((r.canvas_json ?? { sides: {} }) as DesignScene),
    assetUrls: assets.map(url).filter((u): u is string => !!u),
  };
}
