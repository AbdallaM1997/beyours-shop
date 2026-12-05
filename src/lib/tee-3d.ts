/**
 * Geometry and controls for the Studio's 3D tee (Figma frame 03b), without three.js so it can be
 * tested. The tee is shaped like a real kids' tee: a rounded body that narrows into sloping
 * shoulders and a scooped neck, sleeves angled down from the shoulders, hems and a ribbed collar.
 *
 * World units: the flat tee drawing (TeeShape, 400 × 420) / 100, centred, y up. The tee's front
 * faces +z and the wearer's left is +x. Every print area is laid on the cloth by a "projector": a
 * box that shines its print straight onto the surface (like a decal), and that maps a point on the
 * tee back to the print area for editing in 3D.
 */
import { designUnits, PRINT_AREA_ON_TEE, PRINT_AREAS_CM, TEE_VIEWBOX, type StudioSide } from "./studio";

export const WORLD_SCALE = 1 / 100;

export type Vec3 = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3) => v(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a: Vec3, k: number) => v(a.x * k, a.y * k, a.z * k);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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

// ——— The tee's shape ———

export const BODY = {
  hemY: -1.9,
  armpitY: 0.78,
  /** Where the body's side meets the shoulder. */
  shoulderY: 1.5,
  /** Half width (x) and half depth (z) of the body. */
  halfWidth: 1.0,
  halfDepth: 0.46,
  /** Squarer than an ellipse: a tee's front and back are fairly flat. */
  roundness: 2.6,
  /** Share of the surface (hem → neck) that is the body tube; the rest is the shoulders. */
  tube: 0.8,
} as const;

export const NECK = { halfWidth: 0.4, halfDepth: 0.31, backY: 1.78, frontDip: 0.24, offsetZ: -0.03 } as const;

/** Neck opening at angle θ (0 = wearer's left side, π/2 = front). */
export function neckPoint(theta: number): Vec3 {
  const s = Math.sin(theta);
  const front = Math.max(0, s) ** 1.6;
  return v(NECK.halfWidth * Math.cos(theta), NECK.backY - NECK.frontDip * front, NECK.offsetZ + NECK.halfDepth * s);
}

const superCos = (t: number, n: number) => Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** (2 / n);
const superSin = (t: number, n: number) => Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** (2 / n);

/** A ring of the body at height y and angle θ, with soft folds low on the sides and a slight flare at the hem. */
function bodyRing(theta: number, y: number): Vec3 {
  const shoulder = smoothstep(BODY.armpitY - 0.2, BODY.shoulderY, y);
  const hem = smoothstep(BODY.hemY + 0.5, BODY.hemY, y);
  const sides = Math.abs(Math.cos(theta)) ** 2;
  const folds = 0.018 * Math.sin(7 * theta + 1.7 * y) * sides * smoothstep(0.6, BODY.hemY, y) + 0.008 * Math.sin(11 * theta - 2.3 * y) * (1 - shoulder);
  const rx = (BODY.halfWidth + 0.03 * hem - 0.03 * shoulder) * (1 + folds);
  const rz = (BODY.halfDepth - 0.13 * shoulder + 0.01 * hem) * (1 + folds * 0.6);
  return v(rx * superCos(theta, BODY.roundness), y, rz * superSin(theta, BODY.roundness));
}

/**
 * A point on the body surface: θ round the body (0 = wearer's left side, π/2 = front), t from the
 * hem (0) up the body tube and over the shoulders to the neck (1).
 */
export function bodyPoint(theta: number, t: number): Vec3 {
  if (t <= BODY.tube) return bodyRing(theta, lerp(BODY.hemY, BODY.shoulderY, t / BODY.tube));
  const s = (t - BODY.tube) / (1 - BODY.tube);
  const outer = bodyRing(theta, BODY.shoulderY);
  const inner = neckPoint(theta);
  // Round over the shoulder along a curve that leaves the body going straight up (no crease where
  // the body meets the shoulders), lifted more at the sides, where the shoulder climbs to the neck.
  const h = Math.min(0.22, Math.max(0.02, (inner.y - outer.y) * 0.7));
  const c = v(outer.x, outer.y + h, outer.z);
  const u = 1 - s;
  return v(u * u * outer.x + 2 * u * s * c.x + s * s * inner.x, u * u * outer.y + 2 * u * s * c.y + s * s * inner.y, u * u * outer.z + 2 * u * s * c.z + s * s * inner.z);
}

export const SLEEVE = {
  /** Where the sleeve's axis leaves the body (x mirrored for the right sleeve). */
  attach: v(0.9, 1.3, 0),
  /** Degrees below horizontal: a tee hanging naturally, sleeve prints facing out to the side. */
  droop: 42,
  /** From inside the body (negative) to the hem. */
  start: -0.28,
  length: 1.0,
  rootRadius: 0.41,
  hemRadius: 0.32,
  /** Front-to-back squash of the sleeve. */
  flatten: 0.9,
} as const;

export type SleeveSide = "leftSleeve" | "rightSleeve";

/** The sleeve's frame: axis start, direction to the hem, the outer side (up and out) and front. */
export function sleeveFrame(side: SleeveSide) {
  const sx = side === "leftSleeve" ? 1 : -1;
  const a = (SLEEVE.droop * Math.PI) / 180;
  const dir = v(sx * Math.cos(a), -Math.sin(a), 0);
  const out = v(sx * Math.sin(a), Math.cos(a), 0);
  return { origin: v(sx * SLEEVE.attach.x, SLEEVE.attach.y, SLEEVE.attach.z), dir, out, front: v(0, 0, 1) };
}

export const sleeveRadius = (s: number) => lerp(SLEEVE.rootRadius, SLEEVE.hemRadius, Math.min(1, Math.max(0, s / SLEEVE.length)));

/** A point on a sleeve: φ round it (0 = the outer side), s along it from SLEEVE.start to the hem. */
export function sleevePoint(side: SleeveSide, phi: number, s: number): Vec3 {
  const f = sleeveFrame(side);
  const r = sleeveRadius(s) * (1 + 0.012 * Math.sin(5 * phi + 4 * s));
  const centre = add(f.origin, mul(f.dir, s));
  return add(centre, add(mul(f.out, r * Math.cos(phi)), mul(f.front, r * SLEEVE.flatten * Math.sin(phi))));
}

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
    const depth = BODY.halfDepth + 0.5;
    return { centre: v(0, a.y, sz * (depth / 2 - 0.1)), right: v(sz, 0, 0), up: v(0, 1, 0), normal: v(0, 0, sz), width, height, depth };
  }
  const f = sleeveFrame(side);
  const mid = SLEEVE.length * 0.5;
  const r = sleeveRadius(mid);
  const up = mul(f.dir, -1);
  // Seen from outside: the shoulder end is up, and right = up × outward.
  return { centre: add(add(f.origin, mul(f.dir, mid)), mul(f.out, r * 0.35)), right: cross(up, f.out), up, normal: f.out, width, height, depth: r * 1.7 };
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
