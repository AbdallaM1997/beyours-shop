import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymobRefundError, refundPaymobPayment } from "@/server/paymob";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("refundPaymobPayment", () => {
  beforeEach(() => {
    vi.stubEnv("PAYMOB_SECRET_KEY", "sk_test_x");
    vi.stubEnv("NEXT_PUBLIC_PAYMOB_PUBLIC_KEY", "pk_test_x");
    vi.stubEnv("PAYMOB_HMAC_SECRET", "h");
    vi.stubEnv("PAYMOB_CARD_INTEGRATION_ID", "1");
    vi.stubEnv("PAYMOB_WALLET_INTEGRATION_ID", "2");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refunds the full amount with the secret key", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200, { id: 55, success: true, pending: false }));
    await expect(refundPaymobPayment({ method: "card", transactionId: "123", amountCents: 51000 })).resolves.toEqual({ refundId: "55", via: "refund" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://accept.paymob.com/api/acceptance/void_refund/refund");
    expect((init!.headers as Record<string, string>).Authorization).toBe("Token sk_test_x");
    expect(JSON.parse(init!.body as string)).toEqual({ transaction_id: "123", amount_cents: "51000" });
  });

  it("falls back to a void for cards when the refund is refused", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply(400, { message: "Transaction not settled yet" }))
      .mockResolvedValueOnce(reply(200, { id: 77, success: true }));
    await expect(refundPaymobPayment({ method: "card", transactionId: "123", amountCents: 51000 })).resolves.toEqual({ refundId: "77", via: "void" });
    expect(fetchMock.mock.calls[1][0]).toBe("https://accept.paymob.com/api/acceptance/void_refund/void");
  });

  it("reports Paymob's reason when nothing worked (wallets have no void)", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(400, { message: "Requested Refund Amount is greater than the maximum" }));
    await expect(refundPaymobPayment({ method: "wallet", transactionId: "9", amountCents: 100 })).rejects.toThrow(
      new PaymobRefundError("Requested Refund Amount is greater than the maximum"),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a declined refund (success false) as a failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200, { id: 5, success: false, pending: false }));
    await expect(refundPaymobPayment({ method: "wallet", transactionId: "9", amountCents: 100 })).rejects.toBeInstanceOf(PaymobRefundError);
  });
});
