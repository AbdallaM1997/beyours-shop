/**
 * Prompt checks for the AI Design Studio. Kept free of network calls so it can be unit-tested.
 * The block list is a first line of defence; a moderation model check is added in M4.
 */

export const BRAND_STYLE_PROMPT =
  "Flat artwork to be printed on a kids' t-shirt: draw only the artwork itself. Bold sticker style, thick black outline, flat bright colors, " +
  "single centered subject, no text unless asked, no logos, friendly and age-appropriate.";

/**
 * Said last in every drawing prompt: the model likes to show the print on a shirt or a child, but
 * the Studio needs the bare artwork. The plain white background is cut away in the browser.
 */
export const ARTWORK_ONLY =
  "Output the artwork alone: NOT a t-shirt mockup, no shirt, no clothing, no person or model wearing it, no photo, no scene, no shadow. " +
  "Plain solid pure white (#FFFFFF) background filling the whole image edge to edge, with a margin so the artwork never touches the edges.";

export const MAX_PROMPT_LENGTH = 200;

// Real brands and well-known characters we must not print (extend from the admin settings in M5).
const BLOCKED_TERMS = [
  "disney", "marvel", "pixar", "mickey", "elsa", "spiderman", "spider-man", "batman", "superman",
  "pokemon", "pikachu", "mario", "sonic", "barbie", "hello kitty", "paw patrol", "bluey",
  "nike", "adidas", "puma", "real madrid", "barcelona", "al ahly", "zamalek", "logo",
];

// Unsafe content for a kids' brand (keep short here; the moderation check covers the rest).
const UNSAFE_TERMS = ["blood", "gun", "weapon", "knife", "nude", "naked", "sexy", "kill", "drugs", "alcohol", "cigarette"];

export type GuardResult = { ok: true; prompt: string } | { ok: false; reason: "empty" | "too_long" | "brand_or_character" | "unsafe" };

export function checkPrompt(raw: string): GuardResult {
  const prompt = raw.trim().replace(/\s+/g, " ");
  if (!prompt) return { ok: false, reason: "empty" };
  if (prompt.length > MAX_PROMPT_LENGTH) return { ok: false, reason: "too_long" };
  const lower = prompt.toLowerCase();
  if (BLOCKED_TERMS.some((t) => lower.includes(t))) return { ok: false, reason: "brand_or_character" };
  if (UNSAFE_TERMS.some((t) => new RegExp(`\\b${t}\\b`).test(lower))) return { ok: false, reason: "unsafe" };
  return { ok: true, prompt };
}

export function buildPrompt(userPrompt: string, style: StudioStyle = "sticker"): string {
  return `${BRAND_STYLE_PROMPT} Style: ${STYLE_HINTS[style]}. Idea: ${userPrompt}. ${ARTWORK_ONLY}`;
}

/** "Cartoon my photo": turn the attached photo into a print in the chosen style. */
export function buildPhotoPrompt(userPrompt: string, style: StudioStyle = "cartoon"): string {
  return `${BRAND_STYLE_PROMPT} Style: ${STYLE_HINTS[style]}. Turn the person or pet in the attached photo into this style, keeping their look recognisable; draw only them, not the photo's background. ${userPrompt}. ${ARTWORK_ONLY}`;
}

/** "Change it": edit the attached print and keep everything else the same. */
export function buildEditPrompt(instruction: string): string {
  return `Edit the attached kids' t-shirt print: ${instruction}. Keep the same subject, bold sticker style, thick black outline, flat bright colors. No text unless asked, no logos. ${ARTWORK_ONLY}`;
}

export type StudioStyle = "sticker" | "cartoon" | "pixel" | "watercolor";

const STYLE_HINTS: Record<StudioStyle, string> = {
  sticker: "die-cut sticker with white border",
  cartoon: "cheerful cartoon illustration",
  pixel: "chunky pixel art",
  watercolor: "soft watercolor with a clean outline",
};

/** Free Studio requests in 24 hours for a visitor who isn't logged in (each one costs up to about EGP 10). */
export const GUEST_DAILY_LIMIT = 3;
/** Free Studio requests in 24 hours for a signed-in customer. */
export const DAILY_LIMIT = 5;
/** Per IP address, so clearing cookies doesn't reset the limit (families share one connection). */
export const DAILY_IP_LIMIT = 30;

export const dailyLimitFor = (signedIn: boolean) => (signedIn ? DAILY_LIMIT : GUEST_DAILY_LIMIT);

export function isOverDailyLimit(usedToday: number, limit = DAILY_LIMIT): boolean {
  return usedToday >= limit;
}
