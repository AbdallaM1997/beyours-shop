/**
 * Admin → Customers: who bought from the shop. A signed-in customer is one row per account; a
 * guest is one row per phone number (checkout stores phones as +20…). Pure so it can be tested;
 * loading is in src/server/admin-customers.ts.
 */
import { countsAsSale, type OverviewOrder } from "./admin-overview";
import { toLatinDigits } from "./auth";
import type { Piasters } from "./price";

export const CUSTOMER_TABS = ["all", "accounts", "guests"] as const;
export type CustomerTab = (typeof CUSTOMER_TABS)[number];

export type CustomerOrder = OverviewOrder & {
  id: string;
  number: number;
  customerId: string | null;
  name: string;
  phone: string;
  email: string | null;
};

export type Account = { id: string; email: string | null; phone: string | null; name: string | null; createdAt: string; staff?: boolean };

export type CustomerSummary = {
  key: string;
  kind: "account" | "guest";
  /** A team member's own account (they ordered as a customer, e.g. a test order). */
  staff: boolean;
  name: string | null;
  email: string | null;
  /** Phones used on orders (newest first), or the account's own phone. */
  phones: string[];
  /** Every order, cancelled ones included. */
  orders: number;
  /** Orders that count as sales, and what they add up to. */
  paidOrders: number;
  spent: Piasters;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  /** When the account was made; null for guests. */
  joinedAt: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUEST_PREFIX = "guest-";

/** URL key: the account id, or "guest-" + the phone's digits. */
export function customerKey(c: { kind: "account"; id: string } | { kind: "guest"; phone: string }): string {
  return c.kind === "account" ? c.id : `${GUEST_PREFIX}${c.phone.replace(/\D/g, "")}`;
}

export function parseCustomerKey(key: string): { kind: "account"; id: string } | { kind: "guest"; phone: string } | null {
  if (UUID.test(key)) return { kind: "account", id: key.toLowerCase() };
  const digits = key.startsWith(GUEST_PREFIX) ? key.slice(GUEST_PREFIX.length) : "";
  return /^20\d{10}$/.test(digits) ? { kind: "guest", phone: `+${digits}` } : null;
}

/** Totals for one customer's orders (any order, newest first or not). */
export function orderTotals(orders: CustomerOrder[]) {
  const sales = orders.filter(countsAsSale);
  const dates = orders.map((o) => o.createdAt).sort();
  return {
    orders: orders.length,
    paidOrders: sales.length,
    spent: sales.reduce((n, o) => n + o.total, 0),
    firstOrderAt: dates[0] ?? null,
    lastOrderAt: dates.at(-1) ?? null,
  };
}

const newestFirst = (a: CustomerOrder, b: CustomerOrder) => b.createdAt.localeCompare(a.createdAt);
const unique = <T,>(xs: (T | null | undefined)[]) => [...new Set(xs.filter((x): x is T => x != null && x !== ""))];

/**
 * One row per account (with or without orders) and per guest phone, most recent buyers first,
 * then the newest accounts.
 */
export function groupCustomers(orders: CustomerOrder[], accounts: Account[]): CustomerSummary[] {
  const byAccount = new Map<string, CustomerOrder[]>();
  const byPhone = new Map<string, CustomerOrder[]>();
  for (const o of orders) {
    const map = o.customerId ? byAccount : byPhone;
    const k = o.customerId ?? o.phone;
    map.set(k, [...(map.get(k) ?? []), o]);
  }

  const accountIds = new Set(accounts.map((a) => a.id));
  // Orders of an account that's gone from the list (e.g. deleted) still show, under its id.
  const known: Account[] = [
    ...accounts,
    ...[...byAccount.keys()].filter((id) => !accountIds.has(id)).map((id) => ({ id, email: null, phone: null, name: null, createdAt: "" })),
  ];

  const rows: CustomerSummary[] = known.map((a) => {
    const mine = (byAccount.get(a.id) ?? []).sort(newestFirst);
    return {
      key: customerKey({ kind: "account", id: a.id }),
      kind: "account",
      staff: !!a.staff,
      name: mine[0]?.name ?? a.name,
      email: a.email ?? mine.find((o) => o.email)?.email ?? null,
      phones: unique([...mine.map((o) => o.phone), a.phone]),
      joinedAt: a.createdAt || null,
      ...orderTotals(mine),
    };
  });

  for (const [phone, list] of byPhone) {
    const mine = list.sort(newestFirst);
    rows.push({
      key: customerKey({ kind: "guest", phone }),
      kind: "guest",
      staff: false,
      name: mine[0].name,
      email: mine.find((o) => o.email)?.email ?? null,
      phones: [phone],
      joinedAt: null,
      ...orderTotals(mine),
    });
  }

  return rows.sort(
    (a, b) =>
      (b.lastOrderAt ?? "").localeCompare(a.lastOrderAt ?? "") || (b.joinedAt ?? "").localeCompare(a.joinedAt ?? "") || a.key.localeCompare(b.key),
  );
}

/** Search by name, email or phone (local 010… or +20…, Arabic digits too), within a tab. */
export function filterCustomers(rows: CustomerSummary[], query: string, tab: CustomerTab = "all"): CustomerSummary[] {
  const q = toLatinDigits(query).trim().toLowerCase();
  const digits = q.replace(/[\s\-+()]/g, "");
  const phoneQuery = /^\d{3,}$/.test(digits) ? digits.replace(/^0+/, "") : null;
  return rows.filter((r) => {
    if (tab === "accounts" && r.kind !== "account") return false;
    if (tab === "guests" && r.kind !== "guest") return false;
    if (!q) return true;
    if (phoneQuery && r.phones.some((p) => p.replace(/\D/g, "").includes(phoneQuery))) return true;
    return !!r.name?.toLowerCase().includes(q) || !!r.email?.toLowerCase().includes(q);
  });
}

export function parseCustomerTab(value: unknown): CustomerTab {
  return CUSTOMER_TABS.includes(value as CustomerTab) ? (value as CustomerTab) : "all";
}

/** Distinct delivery places a customer used, newest first ("Cairo · Nasr City"). */
export function deliveryPlaces(addresses: { governorate: { en: string }; city: string }[]): string[] {
  return unique(addresses.map((a) => `${a.governorate.en} · ${a.city.trim()}`));
}
