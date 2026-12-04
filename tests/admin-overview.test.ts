import { describe, expect, it } from "vitest";
import { barShares, countsAsSale, lastDays, LOW_STOCK, lowStock, shopDay, summarizeAi, summarizeSales, type OverviewOrder } from "@/lib/admin-overview";

describe("shop days (Cairo time)", () => {
  it("rolls over at Cairo midnight, winter and summer", () => {
    expect(shopDay("2026-12-04T21:59:00Z")).toBe("2026-12-04"); // 23:59 UTC+2
    expect(shopDay("2026-12-04T22:30:00Z")).toBe("2026-12-05");
    expect(shopDay("2026-07-01T21:30:00Z")).toBe("2026-07-02"); // 00:30 UTC+3
  });

  it("counts back calendar days across months", () => {
    expect(lastDays(new Date("2026-03-02T10:00:00Z"), 4)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(lastDays(new Date("2026-12-04T22:30:00Z"), 2)).toEqual(["2026-12-04", "2026-12-05"]);
  });
});

describe("what counts as a sale", () => {
  it("counts cash on delivery when placed and online orders once paid", () => {
    expect(countsAsSale({ status: "new", paymentMethod: "cod", paymentStatus: "pending" })).toBe(true);
    expect(countsAsSale({ status: "new", paymentMethod: "card", paymentStatus: "pending" })).toBe(false);
    expect(countsAsSale({ status: "printing", paymentMethod: "wallet", paymentStatus: "paid" })).toBe(true);
  });

  it("leaves out cancelled, returned and refunded orders", () => {
    expect(countsAsSale({ status: "cancelled", paymentMethod: "cod", paymentStatus: "pending" })).toBe(false);
    expect(countsAsSale({ status: "returned", paymentMethod: "card", paymentStatus: "paid" })).toBe(false);
    expect(countsAsSale({ status: "delivered", paymentMethod: "card", paymentStatus: "refunded" })).toBe(false);
  });
});

describe("summarizeSales", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  const order = (createdAt: string, total: number, extra: Partial<OverviewOrder> = {}): OverviewOrder => ({
    status: "new",
    paymentMethod: "cod",
    paymentStatus: "pending",
    total,
    createdAt,
    ...extra,
  });

  it("adds up today, 7 days and 30 days", () => {
    const s = summarizeSales(
      [
        order("2026-12-04T08:00:00Z", 45000),
        order("2026-12-03T22:10:00Z", 30000), // 00:10 on the 4th in Cairo
        order("2026-12-01T10:00:00Z", 20000, { paymentMethod: "card", paymentStatus: "paid", status: "printing" }),
        order("2026-11-20T10:00:00Z", 10000),
        order("2026-11-01T10:00:00Z", 99900), // older than 30 days
        order("2026-12-04T09:00:00Z", 50000, { status: "cancelled" }),
        order("2026-12-04T09:30:00Z", 60000, { paymentMethod: "card" }), // not paid yet
      ],
      now,
    );
    expect(s.today).toEqual({ orders: 2, sales: 75000 });
    expect(s.week).toEqual({ orders: 3, sales: 95000 });
    expect(s.month).toEqual({ orders: 4, sales: 105000 });
    expect(s.averageOrder).toBe(26250);
    expect(s.awaitingPayment).toBe(1);
  });

  it("gives one chart entry per day, oldest first, with empty days", () => {
    const s = summarizeSales([order("2026-12-02T10:00:00Z", 12000)], now);
    expect(s.daily).toHaveLength(14);
    expect(s.daily[0].day).toBe("2026-11-21");
    expect(s.daily.at(-1)).toEqual({ day: "2026-12-04", orders: 0, sales: 0 });
    expect(s.daily.at(-3)).toEqual({ day: "2026-12-02", orders: 1, sales: 12000 });
  });

  it("has no average without sales", () => {
    expect(summarizeSales([], now).averageOrder).toBe(0);
  });
});

describe("chart and stock helpers", () => {
  it("scales bars to the best day", () => {
    expect(barShares([0, 50, 100])).toEqual([0, 0.5, 1]);
    expect(barShares([0, 0])).toEqual([0, 0]);
  });

  it("lists low stock emptiest first", () => {
    const rows = [
      { productId: "a", product: "Thunder", size: "10-11", color: "white", stock: 2 },
      { productId: "a", product: "Thunder", size: "4-5", color: "white", stock: 2 },
      { productId: "b", product: "Bolt", size: "2-3", color: "pink", stock: 0 },
      { productId: "b", product: "Bolt", size: "2-3", color: "blue", stock: LOW_STOCK + 1 },
    ];
    expect(lowStock(rows).map((r) => `${r.product} ${r.size} ${r.stock}`)).toEqual(["Bolt 2-3 0", "Thunder 4-5 2", "Thunder 10-11 2"]);
    expect(lowStock(rows, 1)).toHaveLength(1);
  });
});

describe("summarizeAi", () => {
  it("counts today's requests and the month's cost", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    const u = summarizeAi(
      [
        { createdAt: "2026-12-04T09:00:00Z", costUsd: 0.16, images: 4, blocked: false },
        { createdAt: "2026-12-04T10:00:00Z", costUsd: 0.001, images: 0, blocked: true },
        { createdAt: "2026-11-20T10:00:00Z", costUsd: 0.04, images: 1, blocked: false },
        { createdAt: "2026-10-01T10:00:00Z", costUsd: 5, images: 4, blocked: false },
      ],
      now,
    );
    expect(u.today).toEqual({ requests: 2, blocked: 1, images: 4, costUsd: expect.closeTo(0.161, 6) });
    expect(u.monthCostUsd).toBeCloseTo(0.201, 6);
  });
});
