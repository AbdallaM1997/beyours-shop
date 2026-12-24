/**
 * Geometry and controls for the Studio's 3D tee (Figma frame 03b), without three.js so it can be
 * tested. The tee is a cloth-simulated tee model (public/models/tshirt.glb, "TShirt Basic
 * Marvelous" by NairoDraw, CC BY 4.0), moved and scaled into the tee coordinates below: y up, the
 * front faces +z and the wearer's left is +x. Prints are painted on the model's own texture, laid
 * out by its sewing pattern (tee-pattern.ts), so 2D, 3D and the print files all agree.
 */
import type { Garment, ModelCredit } from "./garments";
import { HOODIE_PATTERN } from "./garments/hoodie-data";
import { SWEATSHIRT_PATTERN } from "./garments/sweatshirt-data";
import type { StudioView } from "./tee-pattern";

export type Vec3 = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const sub = (a: Vec3, b: Vec3) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a: Vec3, k: number) => v(a.x * k, a.y * k, a.z * k);

// ——— The tee model ———

/**
 * The model's raw positions (centimetres, y up, front +z) run from the hem at y 100 to the back of
 * the neck at y 166. They are scaled so the tee stands from y −1.9 to 1.78, as the flat drawing
 * does, and centred front to back.
 */
export const TEE_MODEL = {
  url: "/models/tshirt.glb",
  scale: 3.68 / 66,
  /** Model point (cm) that lands on the tee's origin. */
  origin: v(0, 100 + 1.9 / (3.68 / 66), -1.05),
  /** Material names: the collar rib (plain, no prints) and the neck label. */
  collar: "FABRIC_2",
  label: "FABRIC_4",
  credit: { title: "TShirt Basic Marvelous", author: "NairoDraw", url: "https://sketchfab.com/3d-models/tshirt-basic-marvelous-61ac2653467c4ac688a4a05af7844a55", license: "CC BY 4.0" },
} as const;

/**
 * Each garment's 3D model. The tee is moved into tee coordinates here (TEE_MODEL) and has its fold
 * shade in a separate file; a prepared garment (scripts/prepare-garment.mjs) is already in place,
 * with its fold shade in its vertex colours and its seam normals on its second texture coordinates.
 */
export type GarmentModel = {
  url: string;
  /** Fold shade baked by scripts/bake-ao.mjs, or null when it is in the model. */
  ao: string | null;
  /** Knit tiles across the model's normal map coordinates. */
  knitRepeat: number;
  /** How strongly the model's own normal map shows. */
  normalScale: number;
  credit: ModelCredit;
};

export const GARMENT_MODELS: Record<Garment, GarmentModel> = {
  tee: { url: TEE_MODEL.url, ao: TEE_MODEL.url.replace(/\.glb$/, ".ao.json"), knitRepeat: 56, normalScale: 0.8, credit: TEE_MODEL.credit },
  hoodie: { url: "/models/hoodie.glb", ao: null, knitRepeat: 40, normalScale: 0.8, credit: HOODIE_PATTERN.credit },
  // Its own normal map already has a coarse knit: softer, and our knit finer.
  sweatshirt: { url: "/models/sweatshirt.glb", ao: null, knitRepeat: 90, normalScale: 0.3, credit: SWEATSHIRT_PATTERN.credit },
};

/** A model point (cm) in tee coordinates. */
export const modelToTee = (p: Vec3): Vec3 => mul(sub(p, TEE_MODEL.origin), TEE_MODEL.scale);

/** The chest and the upper back on the model's surface: where the camera looks when zoomed in. */
export const VIEW_FOCUS: Record<StudioView, Vec3> = { front: v(0, 0.35, 0.67), back: v(0, 0.35, -0.75) };

/** The turn that shows a side to the camera (degrees, as the angle slider reads). */
export const VIEW_FACING: Record<StudioView, number> = { front: 0, back: 180 };

// ——— Turning and zooming ———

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

export const ZOOM = { min: 0.8, max: 2.2, step: 0.2, initial: 1 } as const;
export const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(z * 10) / 10));

/** Degrees the tee turns per second while auto-spin is on. */
export const AUTO_SPIN_DEG_PER_S = 40;
