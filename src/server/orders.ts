import "server-only";
import { allApproved, type DesignStatus } from "@/lib/design-review";
import type { OrderStatus, PaymentStatus } from "@/lib/order-status";
import type { PaymentMethod } from "@/lib/checkout";
import { createClient, createServiceClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OrderAddress = {
  governorate: { en: string; ar: string };
  city: string;
  street: string;
  building: string;
  floor?: string;
  apartment?: string;
  landmark?: string;
};

export type OrderItemView = {
  qty: number;
  unitPrice: number;
  /** Print price per tee for custom designs (0 for ready-made tees). */
  customPrint: number;
  size: string;
  color: string;
  name: { en: string; ar: string };
  slug: string;
  sku: string;
  designId: string | null;
  /** Where the custom design is in the team's check (null for ready-made tees). */
  designStatus: DesignStatus | null;
};

export type OrderView = {
  id: string;
  number: number;
  locale: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotal: number;
  shippingFee: number;
  total: number;
  customerName: string;
  phone: string;
  email: string | null;
  notes: string | null;
  address: OrderAddress;
  createdAt: string;
  items: OrderItemView[];
};

const ORDER_SELECT =
  "id, number, locale, status, payment_method, payment_status, subtotal, shipping_fee, total, customer_name, phone, email, notes, address, created_at, " +
  "order_items(qty, unit_price, custom_print_price, design_id, design:designs(status), variant:product_variants(age_size, color, sku, product:products(name_en, name_ar, slug)))";

type OrderRow = {
  id: string;
  number: number;
  locale: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal: number;
  shipping_fee: number;
  total: number;
  customer_name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  address: OrderAddress;
  created_at: string;
  order_items: {
    qty: number;
    unit_price: number;
    custom_print_price: number;
    design_id: string | null;
    design: { status: DesignStatus } | null;
    variant: { age_size: string; color: string; sku: string; product: { name_en: string; name_ar: string; slug: string } };
  }[];
};

function toView(r: OrderRow): OrderView {
  return {
    id: r.id,
    number: r.number,
    locale: r.locale,
    status: r.status,
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    subtotal: r.subtotal,
    shippingFee: r.shipping_fee,
    total: r.total,
    customerName: r.customer_name,
    phone: r.phone,
    email: r.email,
    notes: r.notes,
    address: r.address,
    createdAt: r.created_at,
    items: r.order_items.map((i) => ({
      qty: i.qty,
      unitPrice: i.unit_price,
      customPrint: i.custom_print_price ?? 0,
      size: i.variant.age_size,
      color: i.variant.color,
      name: { en: i.variant.product.name_en, ar: i.variant.product.name_ar },
      slug: i.variant.product.slug,
      sku: i.variant.sku,
      designId: i.design_id,
      designStatus: i.design?.status ?? null,
    })),
  };
}

/**
 * One order by id, for the confirmation page. Guests have no session, so this reads with the
 * service key: the random UUID in the link is what lets the customer see it.
 */
export async function getOrderById(id: string): Promise<OrderView | null> {
  if (!UUID.test(id) || !process.env.SUPABASE_SECRET_KEY) return null;
  const { data, error } = await createServiceClient().from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle<OrderRow>();
  if (error) console.error("getOrderById", error.message);
  return data ? toView(data) : null;
}

export type OrderSummary = Pick<OrderView, "id" | "number" | "status" | "paymentStatus" | "total" | "createdAt">;

/** The signed-in customer's orders (row-level security limits them to their own). */
export async function listMyOrders(): Promise<OrderSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select("id, number, status, payment_status, total, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) console.error("listMyOrders", error.message);
  return (data ?? []).map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.payment_status,
    total: o.total,
    createdAt: o.created_at,
  }));
}

type ItemDesign = { design_id: string | null; design: { status: DesignStatus } | { status: DesignStatus }[] | null };

/** Status of each custom design on an order's items. */
export function designStatuses(items: ItemDesign[]): (DesignStatus | null)[] {
  return items.filter((i) => i.design_id).map((i) => (Array.isArray(i.design) ? i.design[0]?.status : i.design?.status) ?? null);
}

export type AdminOrderRow = OrderSummary & {
  customerName: string;
  phone: string;
  paymentMethod: PaymentMethod;
  governorate: { en: string; ar: string };
  itemCount: number;
  hasCustomDesign: boolean;
  designsApproved: boolean;
};

/** Latest orders for the admin list, optionally filtered by status. Staff only (checked by the caller). */
export async function listOrdersForAdmin(status?: OrderStatus): Promise<AdminOrderRow[]> {
  if (!process.env.SUPABASE_SECRET_KEY) return [];
  let q = createServiceClient()
    .from("orders")
    .select("id, number, status, payment_status, payment_method, total, created_at, customer_name, phone, address, order_items(qty, design_id, design:designs(status))")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) console.error("listOrdersForAdmin", error.message);
  return (data ?? []).map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    total: o.total,
    createdAt: o.created_at,
    customerName: o.customer_name,
    phone: o.phone,
    governorate: (o.address as OrderAddress).governorate,
    itemCount: o.order_items.reduce((n: number, i: { qty: number }) => n + i.qty, 0),
    hasCustomDesign: o.order_items.some((i: { design_id: string | null }) => !!i.design_id),
    designsApproved: allApproved(designStatuses(o.order_items)),
  }));
}

export type OrderEvent = { kind: "placed" | "status" | "payment" | "design"; from: string | null; to: string; actor: string | null; at: string };

export type AdminOrderDetail = OrderView & {
  staffNote: string | null;
  paymobOrderId: string | null;
  paymobTransactionId: string | null;
  paymobRefundId: string | null;
  updatedAt: string;
  customerId: string | null;
  hasCustomDesign: boolean;
  designsApproved: boolean;
  events: OrderEvent[];
  /** Customer emails Resend accepted, oldest first. */
  emails: { kind: string; at: string }[];
};

/** Everything about one order for the admin page. Staff only (checked by the caller). */
export async function getOrderForAdmin(id: string): Promise<AdminOrderDetail | null> {
  if (!UUID.test(id) || !process.env.SUPABASE_SECRET_KEY) return null;
  const db = createServiceClient();
  const [{ data: row, error }, { data: extra }, { data: events }, { data: sentEmails }] = await Promise.all([
    db.from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle<OrderRow>(),
    db
      .from("orders")
      .select("staff_note, paymob_order_id, paymob_transaction_id, paymob_refund_id, updated_at, customer_id")
      .eq("id", id)
      .maybeSingle(),
    db.from("order_events").select("kind, from_value, to_value, actor_id, created_at").eq("order_id", id).order("created_at").order("id"),
    db.from("order_notifications").select("kind, created_at").eq("order_id", id).eq("channel", "email").not("provider_id", "is", null).order("created_at"),
  ]);
  if (error) console.error("getOrderForAdmin", error.message);
  if (!row || !extra) return null;

  // Show staff by email in the history.
  const actorIds = [...new Set((events ?? []).map((e) => e.actor_id).filter((a): a is string => !!a))];
  const emails = new Map<string, string>();
  await Promise.all(
    actorIds.map(async (a) => {
      const { data } = await db.auth.admin.getUserById(a);
      if (data.user?.email) emails.set(a, data.user.email);
    }),
  );

  const view = toView(row);
  return {
    ...view,
    staffNote: extra.staff_note,
    paymobOrderId: extra.paymob_order_id,
    paymobTransactionId: extra.paymob_transaction_id,
    paymobRefundId: extra.paymob_refund_id,
    updatedAt: extra.updated_at,
    customerId: extra.customer_id,
    hasCustomDesign: view.items.some((i) => !!i.designId),
    designsApproved: allApproved(view.items.filter((i) => i.designId).map((i) => i.designStatus)),
    events: (events ?? []).map((e) => ({
      kind: e.kind,
      from: e.from_value,
      to: e.to_value,
      actor: e.actor_id ? (emails.get(e.actor_id) ?? "staff") : null,
      at: e.created_at,
    })),
    emails: (sentEmails ?? []).map((e) => ({ kind: e.kind, at: e.created_at })),
  };
}
