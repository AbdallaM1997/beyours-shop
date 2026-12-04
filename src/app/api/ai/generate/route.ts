import { NextResponse } from "next/server";
import { z } from "zod";
import { aiConfigured } from "@/server/ai/client";
import { remainingFrom, runStudioRequest, usageToday } from "@/server/ai/generate";
import { DAILY_LIMIT } from "@/server/ai/guard";
import { identify } from "@/server/visitor";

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

/** How many free Studio requests are left today. */
export async function GET() {
  if (!aiConfigured() || !process.env.SUPABASE_SECRET_KEY) return NextResponse.json({ remaining: 0, limit: DAILY_LIMIT, available: false });
  const remaining = remainingFrom(await usageToday(await identify()));
  return NextResponse.json({ remaining, limit: DAILY_LIMIT, available: true });
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ reason: "invalid" }, { status: 400 });
  if (parsed.data.mode === "edit" && !parsed.data.image) return NextResponse.json({ reason: "invalid" }, { status: 400 });
  if (!aiConfigured() || !process.env.SUPABASE_SECRET_KEY) return NextResponse.json({ reason: "unavailable" }, { status: 503 });

  const who = await identify();
  try {
    const result = await runStudioRequest({ ...parsed.data, who });
    if (!result.ok) {
      const status = result.reason === "rate_limited" ? 429 : 422;
      return NextResponse.json({ reason: result.reason, remaining: result.remaining }, { status });
    }
    return NextResponse.json({ images: result.images, remaining: result.remaining });
  } catch (err) {
    // Google refusing for billing or quota (402 / 429) is "unavailable" for the customer.
    const status = (err as { status?: number }).status;
    const outOfQuota = status === 402 || status === 429;
    console.error(outOfQuota ? "Studio AI unavailable: Gemini billing or quota" : "Studio AI request failed", err);
    return NextResponse.json({ reason: outOfQuota ? "unavailable" : "error" }, { status: outOfQuota ? 503 : 500 });
  }
}
