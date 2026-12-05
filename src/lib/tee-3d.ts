/**
 * Geometry and controls for the Studio's 3D tee (Figma frame 03b), without three.js so it can be
 * tested. The tee is a cloth-simulated tee model (public/models/tshirt.glb, "TShirt Basic
 * Marvelous" by NairoDraw, CC BY 4.0), moved and scaled into the tee coordinates below.
 *
 * World units: the flat tee drawing (TeeShape, 400 × 420) / 100, centred, y up. The tee's front
 * faces +z and the wearer's left is +x. Every print area is laid on the cloth by a "projector": a
 * box that shines its print straight onto the surface (like a decal), and that maps a point on the
 * tee back to the print area for editing in 3D. The projectors were fitted to the model's surface.
 */
import { PRINT_AREA_ON_TEE, PRINT_AREAS_CM, TEE_VIEWBOX, designUnits, type StudioSide } from "./studio";

export const WORLD_SCALE = 1 / 100;

export type Vec3 = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3) => v(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a: Vec3, k: number) => v(a.x * k, a.y * k, a.z * k);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);

/** Centre and size of the front / back print area on the 3D tee, in world units (as on the flat drawing). */
export function printAreaWorld() {
  const a = PRINT_AREA_ON_TEE;
  return {
    x: (a.x + a.width / 2 - TEE_VIEWBOX.width / 2) * WORLD_SCALE,
    y: (TEE_VIEWBOX.height / 2 - (a.y + a.height / 2)) * WORLD_SCALE,
    width: a.width * WORLD_SCALE,
    height: a.height * WORLD_SCALE,
  };
}

/** World units per centimetre of print: the 25 cm front print is as wide as on the drawing. */
export const WORLD_PER_CM = printAreaWorld().width / PRINT_AREAS_CM.front.width;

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
  /** Mesh names: the fabric pieces (body, sleeves, collar) and the neck label. */
  label: "FABRIC_4",
  credit: { title: "TShirt Basic Marvelous", author: "NairoDraw", url: "https://sketchfab.com/3d-models/tshirt-basic-marvelous-61ac2653467c4ac688a4a05af7844a55", license: "CC BY 4.0" },
} as const;

/** A model point (cm) in tee coordinates. */
export const modelToTee = (p: Vec3): Vec3 => mul(sub(p, TEE_MODEL.origin), TEE_MODEL.scale);

/** Front / back surface depth (z) at the chest, and the sleeves, as measured on the model. */
export const TEE_SHAPE = {
  hemY: -1.9,
  neckY: 1.78,
  frontZ: 0.67,
  backZ: -0.75,
  /** The outer line of the left sleeve, hem to shoulder (the right one mirrors it). */
  sleeveHem: v(1.6, 0.62, -0.17),
  sleeveShoulder: v(1.35, 1.35, -0.17),
} as const;

export type SleeveSide = "leftSleeve" | "rightSleeve";

// ——— Print projectors ———

export type Projector = {
  centre: Vec3;
  /** The print's right, up and outward directions on the tee. */
  right: Vec3;
  up: Vec3;
  normal: Vec3;
  /** Print size and how deep the projection reaches, world units. */
  width: number;
  height: number;
  depth: number;
};

/** Where each print area sits on the 3D tee. */
export function projector(side: StudioSide): Projector {
  const cm = PRINT_AREAS_CM[side];
  const width = cm.width * WORLD_PER_CM;
  const height = cm.height * WORLD_PER_CM;
  if (side === "front" || side === "back") {
    const a = printAreaWorld();
    const sz = side === "front" ? 1 : -1;
    // From the middle of the tee out past the cloth: reaches the curve at the sides, never the other panel.
    return { centre: v(0, a.y, sz * 0.5), right: v(sz, 0, 0), up: v(0, 1, 0), normal: v(0, 0, sz), width, height, depth: 1 };
  }
  const sx = side === "leftSleeve" ? 1 : -1;
  const hem = v(sx * TEE_SHAPE.sleeveHem.x, TEE_SHAPE.sleeveHem.y, TEE_SHAPE.sleeveHem.z);
  const shoulder = v(sx * TEE_SHAPE.sleeveShoulder.x, TEE_SHAPE.sleeveShoulder.y, TEE_SHAPE.sleeveShoulder.z);
  const along = sub(shoulder, hem);
  const up = mul(along, 1 / Math.hypot(along.x, along.y, along.z));
  // Outward: across the sleeve, away from the body (and a little up).
  const n = v(sx * up.y, -sx * up.x, 0);
  // The print starts a little above the hem; the box reaches from just outside the cloth into the sleeve.
  const onCloth = add(hem, mul(up, 0.1 + height / 2));
  const depth = 0.6;
  return { centre: sub(onCloth, mul(n, 0.2)), right: cross(up, n), up, normal: n, width, height, depth };
}

/**
 * Where a point on the tee (tee coordinates) falls on a print area, in that area's design units,
 * or null when it is outside the area or on the far side of the tee.
 */
export function pointToArea(side: StudioSide, p: Vec3): { x: number; y: number } | null {
  const pr = projector(side);
  const d = sub(p, pr.centre);
  const u = dot(d, pr.right) / pr.width + 0.5;
  const w = 0.5 - dot(d, pr.up) / pr.height;
  if (u < 0 || u > 1 || w < 0 || w > 1 || Math.abs(dot(d, pr.normal)) > pr.depth / 2) return null;
  const units = designUnits(side);
  return { x: u * units.width, y: w * units.height };
}

/**
 * Where a ray (tee coordinates) crosses an area's print plane, in design units, whether or not it
 * is inside the area: used while dragging a layer so it can be pulled to the edge.
 */
export function rayToArea(side: StudioSide, origin: Vec3, dir: Vec3): { x: number; y: number } | null {
  const pr = projector(side);
  const denom = dot(dir, pr.normal);
  if (Math.abs(denom) < 1e-6) return null;
  const t = dot(sub(pr.centre, origin), pr.normal) / denom;
  const d = sub(add(origin, mul(dir, t)), pr.centre);
  const units = designUnits(side);
  return { x: (dot(d, pr.right) / pr.width + 0.5) * units.width, y: (0.5 - dot(d, pr.up) / pr.height) * units.height };
}

/** The turn that shows an area to the camera (degrees, as the angle slider reads); sleeves from three-quarters, with a bit of the front. */
export const AREA_ANGLES: Record<StudioSide, number> = { front: 0, back: 180, leftSleeve: 300, rightSleeve: 60 };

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
