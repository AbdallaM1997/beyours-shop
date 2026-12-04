import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { getUser } from "@/server/session";

/** httpOnly cookie that identifies a browser for guests (AI limits, saved designs). */
export const VISITOR_COOKIE = "by_vid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Who = { userId: string | null; visitorId: string; ipHash: string };

/** The visitor cookie if this browser has a valid one. */
export async function currentVisitorId(): Promise<string | null> {
  const value = (await cookies()).get(VISITOR_COOKIE)?.value;
  return value && UUID.test(value) ? value : null;
}

/**
 * Who is asking: the signed-in customer, else this browser's visitor cookie (created here if
 * missing, so call this only from route handlers and server actions), plus a hash of the IP.
 */
export async function identify(): Promise<Who> {
  const [jar, h, user, existing] = await Promise.all([cookies(), headers(), getUser(), currentVisitorId()]);
  const visitorId = existing ?? randomUUID();
  if (!existing) {
    jar.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`beyours-studio:${ip}`).digest("hex").slice(0, 32);
  return { userId: user?.id ?? null, visitorId, ipHash };
}
