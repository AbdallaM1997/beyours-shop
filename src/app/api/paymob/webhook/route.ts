import { NextResponse, type NextRequest } from "next/server";
import { hmacStringFromTransaction, resultFromTransaction } from "@/lib/paymob";
import { verifyHmac } from "@/server/paymob-hmac";
import { applyPaymobResult } from "@/server/payments";

/**
 * Paymob "transaction processed" callback (server to server). This is the source of truth for
 * online payments. The HMAC proves it came from Paymob; anything unsigned is rejected.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { type?: string; obj?: Record<string, unknown> } | null;
  if (!body?.obj) return NextResponse.json({ ok: false }, { status: 400 });
  // Paymob also sends other callback types (e.g. TOKEN); only transactions change orders.
  if (body.type && body.type !== "TRANSACTION") return NextResponse.json({ ok: true, ignored: body.type });

  const secret = process.env.PAYMOB_HMAC_SECRET ?? "";
  if (!verifyHmac(hmacStringFromTransaction(body.obj), request.nextUrl.searchParams.get("hmac"), secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  await applyPaymobResult(resultFromTransaction(body.obj));
  return NextResponse.json({ ok: true });
}
