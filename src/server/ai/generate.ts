import "server-only";
import { imageCost, roundCost, type ImageSize } from "@/lib/ai-cost";
import { createServiceClient } from "@/lib/supabase/server";
import { ai } from "./client";
import {
  buildEditPrompt,
  buildPhotoPrompt,
  buildPrompt,
  checkPrompt,
  DAILY_IP_LIMIT,
  dailyLimitFor,
  type StudioStyle,
} from "./guard";
import { checkImage, checkRequest } from "./moderation";

// Nano Banana 2. Model ids: https://ai.google.dev/gemini-api/docs/image-generation
export const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL ?? "gemini-3.1-flash-image";
/** Options are drawn small (cheaper); the print file is upscaled later. */
export const OPTION_SIZE: ImageSize = "512";
export const OPTION_COUNT = 4;

export type Image = { mimeType: string; data: string };
import type { Who } from "@/server/visitor";
export type { Who };

export type StudioRequest = {
  /** generate: new options from an idea (and optional photo). edit: change one picked image. */
  mode: "generate" | "edit";
  prompt: string;
  style?: StudioStyle;
  /** generate: a photo to cartoon. edit: the image to change. */
  image?: Image;
  who: Who;
};

export type FailReason = "empty" | "too_long" | "brand_or_character" | "unsafe" | "unsafe_result" | "rate_limited" | "no_image";
export type StudioResult = { ok: true; images: Image[]; remaining: number } | { ok: false; reason: FailReason; remaining: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Requests that reached the model in the last 24 hours, for this customer and this IP. */
export async function usageToday(who: Who) {
  const db = createServiceClient();
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const own = db.from("generations").select("id", { count: "exact", head: true }).gte("created_at", since).is("reason", null);
  const [mine, ip] = await Promise.all([
    who.userId ? own.eq("user_id", who.userId) : own.eq("visitor_id", who.visitorId),
    db.from("generations").select("id", { count: "exact", head: true }).gte("created_at", since).is("reason", null).eq("ip_hash", who.ipHash),
  ]);
  return { mine: mine.count ?? 0, ip: ip.count ?? 0 };
}

export function remainingFrom(usage: { mine: number; ip: number }, signedIn: boolean) {
  return Math.max(0, Math.min(dailyLimitFor(signedIn) - usage.mine, DAILY_IP_LIMIT - usage.ip));
}

/** What the Studio shows: tries left, the daily limit, and whether logging in would give more. */
export async function allowance(who: Who) {
  const usage = await usageToday(who);
  const signedIn = !!who.userId;
  return { remaining: remainingFrom(usage, signedIn), limit: dailyLimitFor(signedIn), loginHelps: !signedIn && usage.ip < DAILY_IP_LIMIT };
}

async function log(req: StudioRequest, row: { cost: number; images: number; reason: FailReason | null }) {
  const { error } = await createServiceClient()
    .from("generations")
    .insert({
      user_id: req.who.userId,
      visitor_id: req.who.userId ? null : req.who.visitorId,
      ip_hash: req.who.ipHash,
      prompt: req.prompt.slice(0, 500),
      model: IMAGE_MODEL,
      kind: req.mode,
      cost_usd: roundCost(row.cost),
      images: row.images,
      reason: row.reason,
      blocked: row.reason !== null,
    });
  if (error) console.error("generations log failed", error.message);
}

async function drawOne(prompt: string, image?: Image): Promise<{ image: Image | null; inputTokens: number }> {
  const parts: Array<{ text: string } | { inlineData: Image }> = [{ text: prompt }];
  if (image) parts.push({ inlineData: image });
  const res = await ai().models.generateContent({
    model: IMAGE_MODEL,
    contents: [{ role: "user", parts }],
    config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: OPTION_SIZE } },
  });
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  return {
    image: part ? { mimeType: part.inlineData!.mimeType ?? "image/png", data: part.inlineData!.data! } : null,
    inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
  };
}

/**
 * The only place the Studio talks to the image model (see CLAUDE.md): daily limits, the word
 * guard, a safety check of the request, the brand style prompt, the drawing, a safety check of
 * every image, and a cost log row in `generations`.
 */
export async function runStudioRequest(req: StudioRequest): Promise<StudioResult> {
  const usage = await usageToday(req.who);
  let remaining = remainingFrom(usage, !!req.who.userId);
  if (remaining <= 0) return { ok: false, reason: "rate_limited", remaining: 0 };

  const guard = checkPrompt(req.prompt);
  if (!guard.ok) return { ok: false, reason: guard.reason, remaining };

  // Ask the safety model first: cheap, and nothing is drawn for a bad request.
  const requestCheck = await checkRequest(guard.prompt, req.mode === "generate" ? req.image : undefined);
  let cost = requestCheck.costUsd;
  if (requestCheck.verdict !== "ok") {
    await log(req, { cost, images: 0, reason: requestCheck.verdict });
    return { ok: false, reason: requestCheck.verdict, remaining };
  }

  const prompt =
    req.mode === "edit" ? buildEditPrompt(guard.prompt) : req.image ? buildPhotoPrompt(guard.prompt, req.style) : buildPrompt(guard.prompt, req.style);
  const count = req.mode === "edit" ? 1 : OPTION_COUNT;
  const drawn = await Promise.all(Array.from({ length: count }, () => drawOne(prompt, req.image)));
  const images = drawn.map((d) => d.image).filter((i): i is Image => !!i);
  cost += imageCost(images.length, OPTION_SIZE, { inputTokens: drawn.reduce((n, d) => n + d.inputTokens, 0) });

  const checks = await Promise.all(images.map((i) => checkImage(i)));
  cost += checks.reduce((n, c) => n + c.costUsd, 0);
  const safe = images.filter((_, n) => checks[n].verdict === "ok");

  const reason: FailReason | null = images.length === 0 ? "no_image" : safe.length === 0 ? "unsafe_result" : null;
  // Failed drawings are logged for the cost, but don't use up the customer's daily tries.
  await log(req, { cost, images: safe.length, reason });
  if (reason) return { ok: false, reason, remaining };

  remaining -= 1;
  return { ok: true, images: safe, remaining };
}
