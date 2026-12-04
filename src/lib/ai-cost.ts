/**
 * Gemini prices in USD (paid tier, standard), from the Gemini API pricing page, Dec 2026.
 * Used to log the cost of every Studio request in the `generations` table.
 */

/** Nano Banana 2 (gemini-3.1-flash-image): price per output image by size. */
export const IMAGE_PRICE_USD = { "512": 0.045, "1K": 0.067, "2K": 0.101, "4K": 0.151 } as const;
export type ImageSize = keyof typeof IMAGE_PRICE_USD;

/** Text/image input to the image model, per 1M tokens. */
const IMAGE_MODEL_INPUT_PER_M = 0.5;

/** Safety-check model (gemini-3.5-flash-lite), per 1M tokens. */
const CHECK_INPUT_PER_M = 0.3;
const CHECK_OUTPUT_PER_M = 2.5;

export type Usage = { inputTokens?: number; outputTokens?: number };

export function imageCost(images: number, size: ImageSize, usage: Usage = {}) {
  return images * IMAGE_PRICE_USD[size] + ((usage.inputTokens ?? 0) * IMAGE_MODEL_INPUT_PER_M) / 1e6;
}

export function checkCost(usage: Usage = {}) {
  return ((usage.inputTokens ?? 0) * CHECK_INPUT_PER_M + (usage.outputTokens ?? 0) * CHECK_OUTPUT_PER_M) / 1e6;
}

/** Round for the numeric(8,4) column. */
export const roundCost = (usd: number) => Math.round(usd * 10000) / 10000;
