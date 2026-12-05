"use server";

import { z } from "zod";
import { MAX_ASSETS } from "@/lib/design";
import { AGE_SIZES, TEE_COLORS } from "@/lib/products";
import { PRINT_PARTS } from "@/lib/tee-pattern";
import { finishDesign, startDesign, type FinishResult, type StartResult } from "@/server/designs";
import { identify } from "@/server/visitor";

const StartBody = z.object({
  color: z.enum(TEE_COLORS),
  size: z.enum(AGE_SIZES),
  printParts: z.array(z.enum(PRINT_PARTS)).min(1).max(PRINT_PARTS.length),
  assets: z.array(z.enum(["png", "jpeg"])).max(MAX_ASSETS),
});

type Unavailable = { ok: false; reason: "unavailable" | "invalid" | "error" };

/** Save step 1: reserve the design and get signed upload URLs for its files. */
export async function startDesignSave(input: unknown): Promise<StartResult | Unavailable> {
  if (!process.env.SUPABASE_SECRET_KEY) return { ok: false, reason: "unavailable" };
  const parsed = StartBody.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  try {
    return await startDesign(await identify(), { ...parsed.data, printParts: [...new Set(parsed.data.printParts)] });
  } catch (err) {
    console.error("startDesignSave failed", err);
    return { ok: false, reason: "error" };
  }
}

/** Save step 2: after the uploads, check the files and store the editor scene. */
export async function finishDesignSave(id: unknown, scene: unknown): Promise<FinishResult | Unavailable> {
  if (!process.env.SUPABASE_SECRET_KEY) return { ok: false, reason: "unavailable" };
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return { ok: false, reason: "invalid" };
  try {
    return await finishDesign(await identify(), parsedId.data, scene);
  } catch (err) {
    console.error("finishDesignSave failed", err);
    return { ok: false, reason: "error" };
  }
}
