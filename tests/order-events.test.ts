import { describe, expect, it } from "vitest";
import { describeEvent, statusLabel, whatsappLink } from "@/lib/order-events";

describe("order history wording", () => {
  it("labels statuses", () => {
    expect(statusLabel("design_check")).toBe("Design check");
    expect(statusLabel("new")).toBe("New");
  });

  it("describes each kind of event and who did it", () => {
    expect(describeEvent({ kind: "placed", from: null, to: "new", actor: null }, "cod")).toEqual({ text: "Order placed (cash on delivery)", by: "customer" });
    expect(describeEvent({ kind: "payment", from: "pending", to: "paid", actor: null }, "card")).toEqual({ text: "Payment: Pending → Paid", by: "Paymob" });
    expect(describeEvent({ kind: "status", from: "new", to: "printing", actor: "staff@example.com" }, "cod")).toEqual({
      text: "Status: New → Printing",
      by: "staff@example.com",
    });
    expect(describeEvent({ kind: "status", from: "new", to: "cancelled", actor: null }, "card").by).toBe("system");
    expect(describeEvent({ kind: "design", from: "design_check", to: "approved", actor: "d@example.com" }, "cod")).toEqual({ text: "Custom design approved", by: "d@example.com" });
    expect(describeEvent({ kind: "design", from: "design_check", to: "rejected", actor: "d@example.com" }, "cod").text).toBe("Custom design needs changes");
  });

  it("builds WhatsApp links from stored numbers", () => {
    expect(whatsappLink("+201012345678")).toBe("https://wa.me/201012345678");
    expect(whatsappLink("")).toBeNull();
  });
});
