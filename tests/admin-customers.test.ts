import { describe, expect, it } from "vitest";
import {
  customerKey,
  deliveryPlaces,
  filterCustomers,
  groupCustomers,
  orderTotals,
  parseCustomerKey,
  parseCustomerTab,
  type Account,
  type CustomerOrder,
} from "@/lib/admin-customers";

const ACCOUNT = "3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f";
const OTHER = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

let n = 1000;
const order = (o: Partial<CustomerOrder>): CustomerOrder => ({
  id: `o${++n}`,
  number: n,
  customerId: null,
  name: "Mona",
  phone: "+201001234567",
  email: null,
  status: "delivered",
  paymentMethod: "cod",
  paymentStatus: "paid",
  total: 50000,
  createdAt: "2026-12-01T10:00:00Z",
  ...o,
});

describe("customer keys", () => {
  it("round-trips accounts and guest phones", () => {
    expect(customerKey({ kind: "guest", phone: "+201001234567" })).toBe("guest-201001234567");
    expect(parseCustomerKey("guest-201001234567")).toEqual({ kind: "guest", phone: "+201001234567" });
    expect(parseCustomerKey(ACCOUNT.toUpperCase())).toEqual({ kind: "account", id: ACCOUNT });
  });

  it("refuses anything else", () => {
    expect(parseCustomerKey("guest-2010")).toBeNull();
    expect(parseCustomerKey("guest-+201001234567")).toBeNull();
    expect(parseCustomerKey("201001234567")).toBeNull();
    expect(parseCustomerTab("guests")).toBe("guests");
    expect(parseCustomerTab("staff")).toBe("all");
  });
});

describe("orderTotals", () => {
  it("counts every order but only sales in what was spent", () => {
    const t = orderTotals([
      order({ total: 40000, createdAt: "2026-11-02T10:00:00Z" }),
      order({ total: 30000, status: "cancelled", createdAt: "2026-12-03T10:00:00Z" }),
      order({ total: 20000, paymentMethod: "card", paymentStatus: "pending", status: "new", createdAt: "2026-11-20T10:00:00Z" }),
    ]);
    expect(t).toEqual({ orders: 3, paidOrders: 1, spent: 40000, firstOrderAt: "2026-11-02T10:00:00Z", lastOrderAt: "2026-12-03T10:00:00Z" });
  });
});

describe("groupCustomers", () => {
  const accounts: Account[] = [
    { id: ACCOUNT, email: "mona@example.com", phone: null, name: null, createdAt: "2026-10-01T10:00:00Z" },
    { id: OTHER, email: "new@example.com", phone: "+201112223334", name: "Sara", createdAt: "2026-12-02T10:00:00Z" },
  ];
  const orders = [
    order({ customerId: ACCOUNT, name: "Mona A.", createdAt: "2026-11-01T10:00:00Z" }),
    order({ customerId: ACCOUNT, name: "Mona Ahmed", phone: "+201009998887", createdAt: "2026-12-01T10:00:00Z" }),
    order({ phone: "+201551112223", name: "Guest Dad", email: "dad@example.com", createdAt: "2026-12-03T10:00:00Z" }),
    order({ phone: "+201551112223", name: "Dad", status: "cancelled", createdAt: "2026-11-15T10:00:00Z" }),
  ];
  const rows = groupCustomers(orders, accounts);

  it("makes one row per account and per guest phone, latest buyers first", () => {
    expect(rows.map((r) => r.key)).toEqual(["guest-201551112223", ACCOUNT, OTHER]);
  });

  it("uses the newest order's name and every phone used", () => {
    const mona = rows.find((r) => r.key === ACCOUNT)!;
    expect(mona).toMatchObject({ kind: "account", name: "Mona Ahmed", email: "mona@example.com", orders: 2, spent: 100000, joinedAt: "2026-10-01T10:00:00Z" });
    expect(mona.phones).toEqual(["+201009998887", "+201001234567"]);
  });

  it("keeps accounts with no orders and guests' emails", () => {
    expect(rows.find((r) => r.key === OTHER)).toMatchObject({ name: "Sara", phones: ["+201112223334"], orders: 0, lastOrderAt: null });
    expect(rows[0]).toMatchObject({ kind: "guest", name: "Guest Dad", email: "dad@example.com", orders: 2, paidOrders: 1, spent: 50000 });
  });

  it("still lists orders of an account that isn't in the list", () => {
    const lost = groupCustomers([order({ customerId: OTHER })], []);
    expect(lost).toHaveLength(1);
    expect(lost[0]).toMatchObject({ key: OTHER, kind: "account", staff: false, joinedAt: null, orders: 1 });
    expect(groupCustomers([], [{ ...accounts[0], staff: true }])[0].staff).toBe(true);
  });

  it("searches by name, email and phone in any form", () => {
    const keys = (q: string, tab?: "all" | "accounts" | "guests") => filterCustomers(rows, q, tab).map((r) => r.key);
    expect(keys("mona")).toEqual([ACCOUNT]);
    expect(keys("DAD@")).toEqual(["guest-201551112223"]);
    expect(keys("0155 111")).toEqual(["guest-201551112223"]);
    expect(keys("٠١٠٠٩٩٩")).toEqual([ACCOUNT]);
    expect(keys("+201112223334")).toEqual([OTHER]);
    expect(keys("", "guests")).toEqual(["guest-201551112223"]);
    expect(keys("dad", "accounts")).toEqual([]);
  });
});

describe("deliveryPlaces", () => {
  it("lists each governorate and city once", () => {
    expect(
      deliveryPlaces([
        { governorate: { en: "Cairo" }, city: "Nasr City " },
        { governorate: { en: "Giza" }, city: "Dokki" },
        { governorate: { en: "Cairo" }, city: "Nasr City" },
      ]),
    ).toEqual(["Cairo · Nasr City", "Giza · Dokki"]);
  });
});
