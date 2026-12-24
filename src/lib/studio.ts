/**
 * Design Studio basics. The Studio itself works on the whole tee (src/lib/tee-pattern.ts). The
 * priced areas are still front, back and each sleeve. Designs saved before the whole-tee Studio
 * had four fixed print areas: front and back 25 × 30 cm and each sleeve 8 × 8 cm, in "design
 * units" of 20 per centimetre, printed at 300 DPI. Those sizes are kept here so old designs still
 * open and their reviews still read right.
 */

export const STUDIO_SIDES = ["front", "back", "leftSleeve", "rightSleeve"] as const;
export type StudioSide = (typeof STUDIO_SIDES)[number];

export const isSleeve = (side: StudioSide) => side === "leftSleeve" || side === "rightSleeve";

export const UNITS_PER_CM = 20;
export const PRINT_DPI = 300;

/** Print area size of each side, in centimetres. */
export const PRINT_AREAS_CM: Record<StudioSide, { width: number; height: number }> = {
  front: { width: 25, height: 30 },
  back: { width: 25, height: 30 },
  leftSleeve: { width: 8, height: 8 },
  rightSleeve: { width: 8, height: 8 },
};

/** Pixels for a length in centimetres at a given DPI (25 cm at 300 DPI → 2953 px). */
export function cmToPx(cm: number, dpi = PRINT_DPI) {
  return Math.round((cm / 2.54) * dpi);
}

/** Old designs: scale from design units to the print file (25 cm = 500 units → 2953 px). */
export const PRINT_MULTIPLIER = cmToPx(PRINT_AREAS_CM.front.width) / (PRINT_AREAS_CM.front.width * UNITS_PER_CM);

/** Old designs: effective print resolution of an image drawn at `scale` (image px per design unit) on the print file. */
export function printDpi(scale: number) {
  return Math.round(PRINT_DPI / (scale * PRINT_MULTIPLIER));
}

/** Below this a picture starts to look soft in print: the Studio warns the customer, the review page the team. */
export const MIN_PRINT_DPI = 120;

export type LayerKind = "ai" | "text" | "sticker" | "photo";

export const STICKERS = [
  { id: "bolt", src: "/brand/bolt.png" },
  { id: "lips", src: "/brand/lips.png" },
  { id: "peace", src: "/brand/peace-hand.png" },
] as const;

/** Ink colours for text, from the brand palette (CSS values resolved by the editor). */
export const TEXT_COLORS = ["#FFBF03", "#F60883", "#98F800", "#2403B8", "#FFFFFF", "#000000"] as const;

/** The Studio's idea tabs; a link can open one with `?tab=` (the Home banner opens "cartoon"). */
export const IDEA_TABS = ["upload", "cartoon", "imagine"] as const;
export type IdeaTab = (typeof IDEA_TABS)[number];

/**
 * sessionStorage key for an idea picked on the Ideas page: the Studio puts it in the "Imagine it"
 * box once and removes it. Kept out of the address so a kid's name never ends up in a link.
 */
export const STUDIO_IDEA_KEY = "beyours:studio-idea";
