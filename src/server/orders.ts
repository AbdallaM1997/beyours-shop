import "server-only";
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
  size: string;
  color: string;
  name: { en: string; ar: string };
  slug: string;
};

export type OrderView = {
  id: string;
  number: number;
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
  "id, number, status, payment_method, payment_status, subtotal, shipping_fee, total, customer_name, phone, email, notes, address, created_at, " +
  "order_items(qty, unit_price, variant:product_variants(age_size, color, product:products(name_en, name_ar, slug)))";

type OrderRow = {
  id: string;
  number: number;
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
  order_items: { qty: number; unit_price: number; variant: { age_size: string; color: string; product: { name_en: string; name_ar: string; slug: string } } }[];
};

function toView(r: OrderRow): OrderView {
  return {
    id: r.id,
    number: r.number,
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
      size: i.variant.age_size,
      color: i.variant.color,
      name: { en: i.variant.product.name_en, ar: i.variant.product.name_ar },
      slug: i.variant.product.slug,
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

export type AdminOrderRow = OrderSummary & {
  customerName: string;
  phone: string;
  paymentMethod: PaymentMethod;
  governorate: { en: string; ar: string };
  itemCount: number;
  hasCustomDesign: boolean;
};

/** Latest orders for the admin list, optionally filtered by status. Staff only (checked by the caller). */
export async function listOrdersForAdmin(status?: OrderStatus): Promise<AdminOrderRow[]> {
  if (!process.env.SUPABASE_SECRET_KEY) return [];
  let q = createServiceClient()
    .from("orders")
    .select("id, number, status, payment_status, payment_method, total, created_at, customer_name, phone, address, order_items(qty, design_id)")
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
  }));
}
