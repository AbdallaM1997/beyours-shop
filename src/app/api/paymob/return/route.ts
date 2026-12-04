import { NextResponse, type NextRequest } from "next/server";
import { hmacStringFromQuery, resultFromQuery } from "@/lib/paymob";
import { verifyHmac } from "@/server/paymob-hmac";
import { applyPaymobResult } from "@/server/payments";

/**
 * Where Paymob sends the customer after paying. The query string is signed with the same HMAC,
 * so a verified result is applied here too (this also makes local testing work without a public
 * webhook URL). Then the customer lands on their order page, which reads the status from the DB.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const secret = process.env.PAYMOB_HMAC_SECRET ?? "";
  const home = new URL("/", request.url);

  if (!verifyHmac(hmacStringFromQuery(params), params.get("hmac"), secret)) return NextResponse.redirect(home);

  const order = await applyPaymobResult(resultFromQuery(params));
  if (!order) return NextResponse.redirect(home);
  return NextResponse.redirect(new URL(`/${order.locale}/order/${order.id}`, request.url));
}
