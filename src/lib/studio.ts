/**
 * Design Studio geometry. The editor works in fixed "design units" (500 × 600, the 25 × 30 cm
 * print area) and scales the view to the screen; the print file is the same scene at 300 DPI.
 */

export const PRINT_AREA_CM = { width: 25, height: 30 } as const;
export const DESIGN_UNITS = { width: 500, height: 600 } as const;
export const PRINT_DPI = 300;

/** Pixels for a length in centimetres at a given DPI (25 cm at 300 DPI → 2953 px). */
export function cmToPx(cm: number, dpi = PRINT_DPI) {
  return Math.round((cm / 2.54) * dpi);
}

export const PRINT_PX = { width: cmToPx(PRINT_AREA_CM.width), height: cmToPx(PRINT_AREA_CM.height) } as const;

/** Scale from design units to the print file: canvas.toDataURL({ multiplier }). */
export const PRINT_MULTIPLIER = PRINT_PX.width / DESIGN_UNITS.width;

/**
 * Where the print area sits on the TeeShape drawing (viewBox 400 × 420), measured from the
 * Figma frame "03 AI Design Studio". Used as percentages to overlay the editor on the tee.
 */
export const TEE_VIEWBOX = { width: 400, height: 420 } as const;
export const PRINT_AREA_ON_TEE = { x: 117, y: 109, width: 166, height: 200 } as const;

export function printAreaStyle() {
  const a = PRINT_AREA_ON_TEE;
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
  return {
    left: pct(a.x, TEE_VIEWBOX.width),
    top: pct(a.y, TEE_VIEWBOX.height),
    width: pct(a.width, TEE_VIEWBOX.width),
    height: pct(a.height, TEE_VIEWBOX.height),
  };
}

/**
 * Scale and position for a new image so it fits `fraction` of the print area, centred
 * (top-left origin, design units).
 */
export function placeImage(imgWidth: number, imgHeight: number, fraction = 0.7) {
  const maxW = DESIGN_UNITS.width * fraction;
  const maxH = DESIGN_UNITS.height * fraction;
  const scale = Math.min(maxW / imgWidth, maxH / imgHeight);
  return {
    scale,
    left: (DESIGN_UNITS.width - imgWidth * scale) / 2,
    top: (DESIGN_UNITS.height - imgHeight * scale) / 2,
  };
}

/** Effective print resolution of an image drawn at `scale` (image px per design unit) on the print file. */
export function printDpi(scale: number) {
  return Math.round(PRINT_DPI / (scale * PRINT_MULTIPLIER));
}

/** Below this a picture starts to look soft in print: the Studio warns the customer, the review page the team. */
export const MIN_PRINT_DPI = 120;

export const STUDIO_SIDES = ["front", "back"] as const;
export type StudioSide = (typeof STUDIO_SIDES)[number];

export type LayerKind = "ai" | "text" | "sticker" | "photo";

export const STICKERS = [
  { id: "bolt", src: "/brand/bolt.png" },
  { id: "lips", src: "/brand/lips.png" },
  { id: "peace", src: "/brand/peace-hand.png" },
] as const;

/** Ink colours for text, from the brand palette (CSS values resolved by the editor). */
export const TEXT_COLORS = ["#FFBF03", "#F60883", "#98F800", "#2403B8", "#FFFFFF", "#000000"] as const;
