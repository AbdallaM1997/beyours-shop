/**
 * Geometry and controls for the Studio's 3D tee preview (Figma frame 03b), without three.js so it
 * can be tested. The 3D tee is the flat tee outline (TEE_PATH) puffed up, with each side's print
 * laid on the print area; world units are tee-drawing units / 100, centred on the drawing.
 */
import { PRINT_AREA_ON_TEE, TEE_VIEWBOX } from "./studio";

export const WORLD_SCALE = 1 / 100;

export type PathCommand =
  | { op: "M" | "L"; x: number; y: number }
  | { op: "Q"; cx: number; cy: number; x: number; y: number }
  | { op: "Z" };

/**
 * The tee outline's SVG path (absolute M, L, Q and Z only) in world units: centred on the
 * drawing, y pointing up.
 */
export function teePathCommands(d: string): PathCommand[] {
  const tokens = d.match(/[MLQZ]|-?\d*\.?\d+/gi) ?? [];
  const out: PathCommand[] = [];
  const pt = (x: string, y: string) => ({ x: (Number(x) - TEE_VIEWBOX.width / 2) * WORLD_SCALE, y: (TEE_VIEWBOX.height / 2 - Number(y)) * WORLD_SCALE });
  for (let i = 0; i < tokens.length; ) {
    const op = tokens[i++].toUpperCase();
    if (op === "M" || op === "L") {
      out.push({ op, ...pt(tokens[i], tokens[i + 1]) });
      i += 2;
    } else if (op === "Q") {
      const c = pt(tokens[i], tokens[i + 1]);
      out.push({ op, cx: c.x, cy: c.y, ...pt(tokens[i + 2], tokens[i + 3]) });
      i += 4;
    } else if (op === "Z") {
      out.push({ op });
    } else {
      throw new Error(`Unsupported path command "${op}"`);
    }
  }
  return out;
}

/** Centre and size of the print area on the 3D tee, in world units. */
export function printAreaWorld() {
  const a = PRINT_AREA_ON_TEE;
  return {
    x: (a.x + a.width / 2 - TEE_VIEWBOX.width / 2) * WORLD_SCALE,
    y: (TEE_VIEWBOX.height / 2 - (a.y + a.height / 2)) * WORLD_SCALE,
    width: a.width * WORLD_SCALE,
    height: a.height * WORLD_SCALE,
  };
}

/** Thickness of the puffed-up tee, in world units: body depth and the rounded edge. */
export const TEE_DEPTH = 0.18;
export const TEE_BEVEL = { thickness: 0.12, size: 0.08, segments: 6 } as const;
/** The print sits just above the front (and back) face so it never flickers into the fabric. */
export const PRINT_OFFSET = TEE_DEPTH / 2 + TEE_BEVEL.thickness + 0.004;

/** Quick turns from the frame: degrees the tee is turned (0 = front facing you). */
export const VIEW_ANGLES = [
  { id: "front", angle: 0 },
  { id: "threeQuarterLeft", angle: 315 },
  { id: "side", angle: 90 },
  { id: "back", angle: 180 },
  { id: "threeQuarterRight", angle: 45 },
] as const;
export type ViewId = (typeof VIEW_ANGLES)[number]["id"];

/** Any angle as 0–359.x degrees. */
export function normalizeAngle(deg: number) {
  return ((deg % 360) + 360) % 360;
}

/** The short way round from one angle to another, in degrees (−180 to 180). */
export function shortestTurn(from: number, to: number) {
  const d = normalizeAngle(to - from);
  return d > 180 ? d - 360 : d;
}

/** Dragging across the preview: a full width turns the tee about one and a half times. */
export function dragTurn(dxPx: number, widthPx: number) {
  return widthPx > 0 ? (dxPx / widthPx) * 540 : 0;
}

/** The quick-turn button that matches an angle, if any (within 1°). */
export function viewAt(angle: number): ViewId | null {
  const a = normalizeAngle(angle);
  return VIEW_ANGLES.find((v) => Math.abs(shortestTurn(a, v.angle)) < 1)?.id ?? null;
}

export const ZOOM = { min: 0.8, max: 1.6, step: 0.2, initial: 1 } as const;
export const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(z * 10) / 10));

/** Degrees the tee turns per second while auto-spin is on. */
export const AUTO_SPIN_DEG_PER_S = 40;
