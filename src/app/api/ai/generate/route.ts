import { createHash, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { aiConfigured } from "@/server/ai/client";
import { remainingFrom, runStudioRequest, usageToday, type Who } from "@/server/ai/generate";
import { DAILY_LIMIT } from "@/server/ai/guard";
import { getUser } from "@/server/session";

const VISITOR_COOKIE = "by_vid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// About 3 MB of base64: the Studio shrinks photos to 1024 px before sending.
const MAX_IMAGE_CHARS = 4_000_000;

const Body = z.object({
  mode: z.enum(["generate", "edit"]).default("generate"),
  prompt: z.string().max(500),
  style: z.enum(["sticker", "cartoon", "pixel", "watercolor"]).optional(),
  image: z
    .object({ mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]), data: z.string().max(MAX_IMAGE_CHARS) })
    .optional(),
});

/** Who is asking: the signed-in customer, else this browser's visitor cookie, plus a hash of the IP. */
async function identify(): Promise<{ who: Who; newVisitor: string | null }> {
  const [jar, h, user] = await Promise.all([cookies(), headers(), getUser()]);
  const existing = jar.get(VISITOR_COOKIE)?.value;
  const visitorId = existing && UUID.test(existing) ? existing : randomUUID();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`beyours-studio:${ip}`).digest("hex").slice(0, 32);
  return { who: { userId: user?.id ?? null, visitorId, ipHash }, newVisitor: visitorId === existing ? null : visitorId };
}

function withVisitor(res: NextResponse, newVisitor: string | null) {
  if (newVisitor) {
    res.cookies.set(VISITOR_COOKIE, newVisitor, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  return res;
}

/** How many free Studio requests are left today. */
export async function GET() {
  if (!aiConfigured() || !process.env.SUPABASE_SECRET_KEY) return NextResponse.json({ remaining: 0, limit: DAILY_LIMIT, available: false });
  const { who, newVisitor } = await identify();
  const remaining = remainingFrom(await usageToday(who));
  return withVisitor(NextResponse.json({ remaining, limit: DAILY_LIMIT, available: true }), newVisitor);
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ reason: "invalid" }, { status: 400 });
  if (parsed.data.mode === "edit" && !parsed.data.image) return NextResponse.json({ reason: "invalid" }, { status: 400 });
  if (!aiConfigured() || !process.env.SUPABASE_SECRET_KEY) return NextResponse.json({ reason: "unavailable" }, { status: 503 });

  const { who, newVisitor } = await identify();
  try {
    const result = await runStudioRequest({ ...parsed.data, who });
    if (!result.ok) {
      const status = result.reason === "rate_limited" ? 429 : 422;
      return withVisitor(NextResponse.json({ reason: result.reason, remaining: result.remaining }, { status }), newVisitor);
    }
    return withVisitor(NextResponse.json({ images: result.images, remaining: result.remaining }), newVisitor);
  } catch (err) {
    // Google refusing for billing or quota (402 / 429) is "unavailable" for the customer.
    const status = (err as { status?: number }).status;
    const outOfQuota = status === 402 || status === 429;
    console.error(outOfQuota ? "Studio AI unavailable: Gemini billing or quota" : "Studio AI request failed", err);
    return withVisitor(NextResponse.json({ reason: outOfQuota ? "unavailable" : "error" }, { status: outOfQuota ? 503 : 500 }), newVisitor);
  }
}
