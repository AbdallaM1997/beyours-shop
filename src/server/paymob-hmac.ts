import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Constant-time check of a Paymob HMAC (hex SHA-512 of the signed string). */
export function verifyHmac(signed: string, received: string | null | undefined, secret: string): boolean {
  if (!received || !secret) return false;
  const expected = createHmac("sha512", secret).update(signed).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received.toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
