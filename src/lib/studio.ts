/**
 * Design Studio geometry. The tee has four print areas: front and back (25 × 30 cm) and each
 * sleeve (8 × 8 cm). The editor works in fixed "design units", 20 per centimetre (the front is
 * 500 × 600), and scales the view to the screen; each print file is its area's scene at 300 DPI.
 */

export const STUDIO_SIDES = ["front", "back", "leftSleeve", "rightSleeve"] as const;
export type StudioSide = (typeof STUDIO_SIDES)[number];

/** Front and back: the big print areas. Sleeves are small and priced separately. */
export const BODY_SIDES = ["front", "back"] as const satisfies readonly StudioSide[];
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

/** The editor's size for a side, in design units (front: 500 × 600, sleeve: 160 × 160). */
export function designUnits(side: StudioSide) {
  const a = PRINT_AREAS_CM[side];
  return { width: a.width * UNITS_PER_CM, height: a.height * UNITS_PER_CM };
}

/** The print file's size for a side, in pixels at 300 DPI (front: 2953 × 3543, sleeve: 945 × 945). */
export function printPx(side: StudioSide) {
  const a = PRINT_AREAS_CM[side];
  return { width: cmToPx(a.width), height: cmToPx(a.height) };
}

/** The front's sizes, kept under their old names (most of the Studio was built for it). */
export const PRINT_AREA_CM = PRINT_AREAS_CM.front;
export const DESIGN_UNITS = designUnits("front");
export const PRINT_PX = printPx("front");

/** Scale from design units to the print file: canvas.toDataURL({ multiplier }). The same for every side. */
export const PRINT_MULTIPLIER = PRINT_PX.width / DESIGN_UNITS.width;

/**
 * Where the print area sits on the TeeShape drawing (viewBox 400 × 420), measured from the
 * Figma frame "03 AI Design Studio". Used as percentages to overlay the editor on the tee.
 */
export const TEE_VIEWBOX = { width: 400, height: 420 } as const;
export const PRINT_AREA_ON_TEE = { x: 117, y: 109, width: 166, height: 200 } as const;
/** The sleeve close-up drawing (SleeveShape, same viewBox) and its square print area. */
export const PRINT_AREA_ON_SLEEVE = { x: 125, y: 120, width: 150, height: 150 } as const;

function pctBox(a: { x: number; y: number; width: number; height: number }) {
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
  return {
    left: pct(a.x, TEE_VIEWBOX.width),
    top: pct(a.y, TEE_VIEWBOX.height),
    width: pct(a.width, TEE_VIEWBOX.width),
    height: pct(a.height, TEE_VIEWBOX.height),
  };
}

/** Where the editor goes on the drawing for a side, as CSS percentages. */
export function printAreaStyle(side: StudioSide = "front") {
  return pctBox(isSleeve(side) ? PRINT_AREA_ON_SLEEVE : PRINT_AREA_ON_TEE);
}

/**
 * Scale and position for a new image so it fits `fraction` of the print area, centred
 * (top-left origin, design units).
 */
export function placeImage(imgWidth: number, imgHeight: number, fraction = 0.7, side: StudioSide = "front") {
  const u = designUnits(side);
  const scale = Math.min((u.width * fraction) / imgWidth, (u.height * fraction) / imgHeight);
  return {
    scale,
    left: (u.width - imgWidth * scale) / 2,
    top: (u.height - imgHeight * scale) / 2,
  };
}

/** Effective print resolution of an image drawn at `scale` (image px per design unit) on the print file. */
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
