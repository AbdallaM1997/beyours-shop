import "server-only";
import {
  customerKey,
  deliveryPlaces,
  groupCustomers,
  orderTotals,
  parseCustomerKey,
  type Account,
  type CustomerOrder,
  type CustomerSummary,
} from "@/lib/admin-customers";
import { UPLOADS_BUCKET } from "@/lib/design";
import type { DesignStatus } from "@/lib/design-review";
import { createServiceClient } from "@/lib/supabase/server";
import type { OrderAddress } from "./orders";

type Db = ReturnType<typeof createServiceClient>;

const ORDER_FIELDS = "id, number, customer_id, customer_name, phone, email, status, payment_method, payment_status, total, created_at";
/** Enough for years of a small shop; the list says so if it's ever reached. */
export const CUSTOMER_ORDER_LIMIT = 5000;
const SIGNED_SECONDS = 30 * 60;

type OrderRow = {
  id: string;
  number: number;
  customer_id: string | null;
  customer_name: string;
  phone: string;
  email: string | null;
  status: CustomerOrder["status"];
  payment_method: CustomerOrder["paymentMethod"];
  payment_status: CustomerOrder["paymentStatus"];
  total: number;
  created_at: string;
};

const toOrder = (o: OrderRow): CustomerOrder => ({
  id: o.id,
  number: o.number,
  customerId: o.customer_id,
  name: o.customer_name,
  phone: o.phone,
  email: o.email,
  status: o.status,
  paymentMethod: o.payment_method,
  paymentStatus: o.payment_status,
  total: o.total,
  createdAt: o.created_at,
});

/** Sign-in emails by user id (Supabase Auth pages at most 1,000 users at a time). */
async function authEmails(db: Db): Promise<Map<string, { email: string | null; phone: string | null; createdAt: string }>> {
  const out = new Map<string, { email: string | null; phone: string | null; createdAt: string }>();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("authEmails", error.message);
      break;
    }
    for (const u of data.users) out.set(u.id, { email: u.email ?? null, phone: u.phone ? `+${u.phone.replace(/^\+/, "")}` : null, createdAt: u.created_at });
    if (data.users.length < 1000) break;
  }
  return out;
}

export type CustomerList = { rows: CustomerSummary[]; capped: boolean };

/** Every customer account and guest phone with their totals. Staff only (checked by the admin layout). */
export async function listCustomers(): Promise<CustomerList> {
  if (!process.env.SUPABASE_SECRET_KEY) return { rows: [], capped: false };
  const db = createServiceClient();
  const [orders, profiles, auth] = await Promise.all([
    db.from("orders").select(ORDER_FIELDS).order("created_at", { ascending: false }).limit(CUSTOMER_ORDER_LIMIT),
    db.from("profiles").select("id, name, phone, created_at").eq("role", "customer").limit(20_000),
    authEmails(db),
  ]);
  if (orders.error) console.error("listCustomers orders", orders.error.message);
  if (profiles.error) console.error("listCustomers profiles", profiles.error.message);

  const list = ((orders.data ?? []) as OrderRow[]).map(toOrder);
  const customerIds = new Set((profiles.data ?? []).map((p) => p.id));
  // Staff who ordered for themselves show too, under their account.
  const extraIds = [...new Set(list.map((o) => o.customerId).filter((id): id is string => !!id && !customerIds.has(id)))];
  const accounts: Account[] = [
    ...(profiles.data ?? []).map((p) => ({ id: p.id, name: p.name, phone: p.phone ?? auth.get(p.id)?.phone ?? null, email: auth.get(p.id)?.email ?? null, createdAt: p.created_at })),
    ...extraIds.map((id) => ({ id, name: null, phone: auth.get(id)?.phone ?? null, email: auth.get(id)?.email ?? null, createdAt: auth.get(id)?.createdAt ?? "", staff: auth.has(id) })),
  ];
  return { rows: groupCustomers(list, accounts), capped: list.length >= CUSTOMER_ORDER_LIMIT };
}

export type CustomerDetailOrder = CustomerOrder & { place: string; items: number; custom: boolean };
export type CustomerDesign = { id: string; status: DesignStatus; color: string; size: string; savedAt: string; previewUrl: string | null };

export type CustomerDetail = {
  summary: CustomerSummary;
  account: { email: string | null; phone: string | null; joinedAt: string; lastSignInAt: string | null; role: string } | null;
  orders: CustomerDetailOrder[];
  places: string[];
  designs: CustomerDesign[];
  /** The same person under the other kind: guest orders with an account's phone, or accounts that used a guest's phone. */
  related: { key: string; label: string }[];
};

const DETAIL_FIELDS = `${ORDER_FIELDS}, address, order_items(qty, design_id)`;
type DetailRow = OrderRow & { address: OrderAddress; order_items: { qty: number; design_id: string | null }[] };

const toDetail = (o: DetailRow): CustomerDetailOrder => ({
  ...toOrder(o),
  place: `${o.address.governorate.en} · ${o.address.city}`,
  items: o.order_items.reduce((n, i) => n + i.qty, 0),
  custom: o.order_items.some((i) => !!i.design_id),
});

/** One customer by list key (account id or guest-<phone digits>). Staff only (checked by the admin layout). */
export async function getCustomer(key: string): Promise<CustomerDetail | null> {
  const parsed = parseCustomerKey(key);
  if (!parsed || !process.env.SUPABASE_SECRET_KEY) return null;
  const db = createServiceClient();

  let rows: DetailRow[];
  let account: CustomerDetail["account"] = null;
  let profileName: string | null = null;
  let related: CustomerDetail["related"] = [];

  if (parsed.kind === "account") {
    const [{ data: user }, { data: profile }, { data }] = await Promise.all([
      db.auth.admin.getUserById(parsed.id),
      db.from("profiles").select("name, phone, role, created_at").eq("id", parsed.id).maybeSingle(),
      db.from("orders").select(DETAIL_FIELDS).eq("customer_id", parsed.id).order("created_at", { ascending: false }),
    ]);
    rows = (data ?? []) as DetailRow[];
    if (!user.user && !profile && rows.length === 0) return null;
    const u = user.user;
    profileName = profile?.name ?? null;
    account = {
      email: u?.email ?? null,
      phone: profile?.phone ?? (u?.phone ? `+${u.phone.replace(/^\+/, "")}` : null),
      joinedAt: profile?.created_at ?? u?.created_at ?? "",
      lastSignInAt: u?.last_sign_in_at ?? null,
      role: profile?.role ?? "customer",
    };
    const phones = [...new Set([...rows.map((o) => o.phone), account.phone].filter((p): p is string => !!p))];
    if (phones.length) {
      const { data: guest } = await db.from("orders").select("phone").is("customer_id", null).in("phone", phones);
      related = [...new Set((guest ?? []).map((g) => g.phone))].map((phone) => ({ key: customerKey({ kind: "guest", phone }), label: `Guest orders with ${phone}` }));
    }
  } else {
    const [{ data }, { data: signedIn }] = await Promise.all([
      db.from("orders").select(DETAIL_FIELDS).is("customer_id", null).eq("phone", parsed.phone).order("created_at", { ascending: false }),
      db.from("orders").select("customer_id").not("customer_id", "is", null).eq("phone", parsed.phone),
    ]);
    rows = (data ?? []) as DetailRow[];
    if (rows.length === 0) return null;
    const ids = [...new Set((signedIn ?? []).map((o) => o.customer_id as string))];
    const users = await Promise.all(ids.map((id) => db.auth.admin.getUserById(id)));
    related = ids.map((id, i) => ({ key: id, label: `Account ${users[i].data.user?.email ?? users[i].data.user?.phone ?? id.slice(0, 8)}` }));
  }

  const orders = rows.map(toDetail);
  const totals = orderTotals(orders);
  const phones = [...new Set([...orders.map((o) => o.phone), account?.phone].filter((p): p is string => !!p))];
  const summary: CustomerSummary = {
    key,
    kind: parsed.kind,
    staff: !!account && account.role !== "customer",
    name: orders[0]?.name ?? profileName,
    email: account?.email ?? orders.find((o) => o.email)?.email ?? null,
    phones,
    joinedAt: account?.joinedAt || null,
    ...totals,
  };

  return { summary, account, orders, places: deliveryPlaces(rows.map((r) => r.address)), designs: await loadDesigns(db, parsed, rows), related };
}

/** Saved designs: the account's own, plus any design on these orders (guests design with a visitor cookie). */
async function loadDesigns(db: Db, who: { kind: "account"; id: string } | { kind: "guest"; phone: string }, rows: DetailRow[]): Promise<CustomerDesign[]> {
  const onOrders = [...new Set(rows.flatMap((r) => r.order_items.map((i) => i.design_id)).filter((id): id is string => !!id))];
  const fields = "id, status, color, size, saved_at, preview_path";
  const [own, ordered] = await Promise.all([
    who.kind === "account"
      ? db.from("designs").select(fields).eq("owner_id", who.id).not("saved_at", "is", null).order("saved_at", { ascending: false }).limit(60)
      : Promise.resolve({ data: [] }),
    onOrders.length ? db.from("designs").select(fields).in("id", onOrders) : Promise.resolve({ data: [] }),
  ]);
  const byId = new Map<string, { id: string; status: DesignStatus; color: string; size: string; saved_at: string | null; preview_path: string | null }>();
  for (const d of [...(own.data ?? []), ...(ordered.data ?? [])]) byId.set(d.id, d);
  const designs = [...byId.values()].filter((d) => d.saved_at).sort((a, b) => b.saved_at!.localeCompare(a.saved_at!));

  const paths = designs.map((d) => d.preview_path).filter((p): p is string => !!p);
  const { data: signed } = paths.length ? await db.storage.from(UPLOADS_BUCKET).createSignedUrls(paths, SIGNED_SECONDS) : { data: [] };
  return designs.map((d) => ({
    id: d.id,
    status: d.status,
    color: d.color,
    size: d.size,
    savedAt: d.saved_at!,
    previewUrl: signed?.find((s) => s.path === d.preview_path)?.signedUrl ?? null,
  }));
}
