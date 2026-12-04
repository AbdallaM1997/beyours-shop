import "server-only";
import { Type } from "@google/genai";
import { checkCost } from "@/lib/ai-cost";
import { ai } from "./client";

/** Small, cheap model that reads prompts and images and says whether they're fine for a kids' tee. */
export const CHECK_MODEL = process.env.GEMINI_CHECK_MODEL ?? "gemini-3.5-flash-lite";

export type Verdict = "ok" | "brand_or_character" | "unsafe";
export type CheckResult = { verdict: Verdict; costUsd: number };

const RULES =
  "You review requests and images for a children's t-shirt printing shop (kids aged 2-14). " +
  "Answer brand_or_character if it asks for or shows a real brand, a logo, a sports club crest, or a known " +
  "cartoon, film, game or comic character (even described without the name). " +
  "Answer unsafe if it contains violence, weapons, blood, gore, horror, nudity, sexual content, drugs, alcohol, " +
  "smoking, hate symbols, insults or anything not suitable for young children. Otherwise answer ok. " +
  "Ordinary animals, monsters, robots, dinosaurs, food, sports, names and a child's own photo are ok.";

const SCHEMA = {
  type: Type.OBJECT,
  properties: { verdict: { type: Type.STRING, enum: ["ok", "brand_or_character", "unsafe"] } },
  required: ["verdict"],
};

async function ask(parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>): Promise<CheckResult> {
  const res = await ai().models.generateContent({
    model: CHECK_MODEL,
    contents: [{ role: "user", parts }],
    config: { systemInstruction: RULES, responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
  });
  const costUsd = checkCost({ inputTokens: res.usageMetadata?.promptTokenCount, outputTokens: res.usageMetadata?.candidatesTokenCount });
  let verdict: Verdict = "unsafe";
  try {
    const v = JSON.parse(res.text ?? "{}").verdict;
    if (v === "ok" || v === "brand_or_character" || v === "unsafe") verdict = v;
  } catch {
    // Unreadable answer: treat as not safe.
  }
  return { verdict, costUsd };
}

/** Check the customer's idea (and any photo they attached) before we spend on drawing it. */
export function checkRequest(prompt: string, image?: { mimeType: string; data: string }) {
  const parts: Parameters<typeof ask>[0] = [{ text: `Customer request: ${prompt}` }];
  if (image) parts.push({ text: "Attached image:" }, { inlineData: image });
  return ask(parts);
}

/** Check a drawn image before the customer sees it. */
export function checkImage(image: { mimeType: string; data: string }) {
  return ask([{ text: "Generated t-shirt print:" }, { inlineData: image }]);
}
