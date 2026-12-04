import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getOrderById = vi.fn();
const sendEmail = vi.fn();
let claimError: { code: string; message: string } | null = null;
let calls: string[] = [];

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/server/site-url", () => ({ siteUrl: async () => "https://beyours.example" }));
vi.mock("@/server/orders", () => ({ getOrderById: (id: string) => getOrderById(id) }));
vi.mock("@/server/email", () => ({
  emailConfigured: () => !!process.env.RESEND_API_KEY,
  sendEmail: (m: unknown) => sendEmail(m),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => ({
    from: () => ({
      insert: async (row: { kind: string }) => (calls.push(`claim ${row.kind}`), { error: claimError }),
      update: (v: { provider_id: string }) => ({ match: async () => (calls.push(`sent ${v.provider_id}`), { error: null }) }),
      upsert: async (row: { kind: string }) => (calls.push(`covered ${row.kind}`), { error: null }),
      delete: () => ({ match: async (k: { kind: string }) => (calls.push(`release ${k.kind}`), { error: null }) }),
    }),
  }),
}));

const { sendOrderEmail } = await import("@/server/order-notifications");

const ID = "8c1f0f5e-0000-4000-8000-000000000001";
const order = {
  id: ID,
  number: 1005,
  locale: "en",
  customerName: "Mona",
  email: "mona@example.com",
  paymentMethod: "cod",
  paymentStatus: "pending",
  total: 51000,
  items: [],
};

describe("sendOrderEmail", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    calls = [];
    claimError = null;
    getOrderById.mockResolvedValue(order);
    sendEmail.mockResolvedValue("msg_1");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    getOrderById.mockReset();
    sendEmail.mockReset();
  });

  it("does nothing when email isn't set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendOrderEmail(ID, "placed", "https://x")).resolves.toBe("skipped");
    expect(getOrderById).not.toHaveBeenCalled();
  });

  it("skips orders without an email address", async () => {
    getOrderById.mockResolvedValue({ ...order, email: null });
    await expect(sendOrderEmail(ID, "placed", "https://x")).resolves.toBe("skipped");
    expect(calls).toEqual([]);
  });

  it("claims the message, sends it once and records Resend's id", async () => {
    await expect(sendOrderEmail(ID, "shipped", "https://x")).resolves.toBe("sent");
    expect(calls).toEqual(["claim shipped", "sent msg_1"]);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "mona@example.com", subject: "Order #1005 is on the way", idempotencyKey: `order-${ID}-shipped` }),
    );
  });

  it("doesn't send the same message twice", async () => {
    claimError = { code: "23505", message: "duplicate key" };
    await expect(sendOrderEmail(ID, "shipped", "https://x")).resolves.toBe("duplicate");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("frees the claim when Resend refuses, so it can be sent later", async () => {
    sendEmail.mockRejectedValue(new Error("domain not verified"));
    await expect(sendOrderEmail(ID, "delivered", "https://x")).resolves.toBe("failed");
    expect(calls).toEqual(["claim delivered", "release delivered"]);
  });

  it("counts a cancellation email with a refund as the refund email too", async () => {
    getOrderById.mockResolvedValue({ ...order, paymentMethod: "card", paymentStatus: "refunded" });
    await sendOrderEmail(ID, "cancelled", "https://x");
    expect(calls).toEqual(["claim cancelled", "sent msg_1", "covered refunded"]);
  });
});
