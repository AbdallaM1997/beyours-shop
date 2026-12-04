import { describe, expect, it } from "vitest";
import { buildOrderEmail, emailForStatus, escapeHtml, type OrderEmailData } from "@/lib/order-email";

const order: OrderEmailData = {
  id: "8c1f0f5e-0000-4000-8000-000000000001",
  number: 1005,
  locale: "en",
  customerName: "Mona",
  paymentMethod: "cod",
  paymentStatus: "pending",
  total: 51000,
  items: [{ name: { en: "Thunder Kid Tee", ar: "تيشيرت ثاندر كيد" }, size: "6-7", color: "pink", qty: 2, unitPrice: 45000 }],
};

describe("order emails", () => {
  it("only emails the customer for shipped, delivered and cancelled", () => {
    expect(emailForStatus("shipped")).toBe("shipped");
    expect(emailForStatus("delivered")).toBe("delivered");
    expect(emailForStatus("cancelled")).toBe("cancelled");
    expect(emailForStatus("printing")).toBeNull();
    expect(emailForStatus("design_check")).toBeNull();
    expect(emailForStatus("returned")).toBeNull();
  });

  it("builds the English order confirmation with items, total and a link", () => {
    const e = buildOrderEmail("placed", order, "https://beyours.example/");
    expect(e.subject).toBe("We got your order #1005");
    expect(e.text).toContain("Hi Mona,");
    expect(e.text).toContain("Thunder Kid Tee · 6–7 yrs · Pink × 2");
    expect(e.text).toContain("pay the courier on delivery");
    expect(e.text).toContain("https://beyours.example/en/order/8c1f0f5e-0000-4000-8000-000000000001");
    expect(e.html).toContain('dir="ltr"');
    expect(e.html).toMatch(/Total: <span[^>]*>EGP\s?510</);
  });

  it("writes Arabic emails right to left, in Arabic", () => {
    const e = buildOrderEmail("placed", { ...order, locale: "ar", paymentMethod: "card", paymentStatus: "paid" }, "https://beyours.example");
    expect(e.subject).toBe("طلبك رقم 1005 وصلنا");
    expect(e.html).toContain('lang="ar" dir="rtl"');
    expect(e.text).toContain("تيشيرت ثاندر كيد · ٦–٧ سنين · بمبي × ٢");
    expect(e.text).toContain("الدفع تم بنجاح.");
    expect(e.text).toContain("/ar/order/");
  });

  it("reminds cash-on-delivery customers to have the money ready when shipped", () => {
    expect(buildOrderEmail("shipped", order, "https://x").text).toMatch(/have EGP\s?510 ready/);
    expect(buildOrderEmail("shipped", { ...order, paymentMethod: "card", paymentStatus: "paid" }, "https://x").text).not.toContain("ready for the courier");
    // Later emails link to the order instead of repeating the items.
    expect(buildOrderEmail("shipped", order, "https://x").text).not.toContain("Thunder Kid");
  });

  it("mentions the refund when a paid order is cancelled", () => {
    const refunded = buildOrderEmail("cancelled", { ...order, paymentMethod: "card", paymentStatus: "refunded" }, "https://x");
    expect(refunded.subject).toBe("Order #1005 was cancelled");
    expect(refunded.text).toMatch(/We refunded EGP\s?510/);
    expect(buildOrderEmail("cancelled", order, "https://x").text).not.toContain("refunded");
  });

  it("escapes customer text in the HTML", () => {
    expect(escapeHtml(`<b>"x" & 'y'</b>`)).toBe("&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;");
    const e = buildOrderEmail("delivered", { ...order, customerName: "<img src=x onerror=alert(1)>" }, "https://x");
    expect(e.html).not.toContain("<img");
    expect(e.html).toContain("&lt;img src=x");
  });
});
