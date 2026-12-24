/**
 * The Studio's whole-garment canvas, without the browser so it can be tested. For the tee it is
 * built from the 3D tee's own sewing pattern (tee-pattern-data.ts); for the hoodie from the garment
 * seen flat from the front and the back (garments/hoodie-data.ts, see garments.ts). Every helper
 * takes the garment.
 *
 * Each view (front, back) is the tee laid flat: that side's body piece and the matching half of
 * each sleeve, folded along the top of the sleeve. A design can go anywhere on it. When saved it
 * is cut into "print parts" (the body and each sleeve half that has ink), each its own print file;
 * the 3D tee shows the same pieces through the model's texture coordinates, so a design lands on
 * the same spot in 2D, in 3D and in print.
 *
 * Units: "cloth" units are the 3D tee's (true proportions); the editor works in design units,
 * UNITS_PER_CLOTH per cloth unit, y down. A design unit becomes centimetres through the chosen
 * size's chest width (cmPerUnit), so the design sits in the same place on every size.
 */
import type { Garment } from "./garments";
import { HOODIE_PATTERN } from "./garments/hoodie-data";
import { SWEATSHIRT_PATTERN } from "./garments/sweatshirt-data";
import { sizeChart } from "./size-guide";
import type { StudioSide } from "./studio";
import { TEE_PATTERN } from "./tee-pattern-data";

export const STUDIO_VIEWS = ["front", "back"] as const;
export type StudioView = (typeof STUDIO_VIEWS)[number];

/** Print files: each body and each sleeve half (front / back) that has ink. */
export const PRINT_PARTS = ["front", "back", "leftSleeve", "rightSleeve", "leftSleeveBack", "rightSleeveBack"] as const;
export type PrintPart = (typeof PRINT_PARTS)[number];

export const isPrintPart = (p: string): p is PrintPart => (PRINT_PARTS as readonly string[]).includes(p);
export const partView = (part: PrintPart): StudioView => (part === "front" || part === "leftSleeve" || part === "rightSleeve" ? "front" : "back");
/** The priced area a part belongs to: a sleeve costs the same whether its front, back or both print. */
export const partArea = (part: PrintPart): StudioSide => (part === "leftSleeveBack" ? "leftSleeve" : part === "rightSleeveBack" ? "rightSleeve" : part);
export const isSleevePart = (part: PrintPart) => part !== "front" && part !== "back";

/** Priced areas of a set of print parts, in STUDIO_SIDES order. */
export function areasOf(parts: readonly PrintPart[]): StudioSide[] {
  const areas = new Set(parts.map(partArea));
  return (["front", "back", "leftSleeve", "rightSleeve"] as const).filter((a) => areas.has(a));
}

export const UNITS_PER_CLOTH = 200;
const MARGIN = 12;

export type Pt = { x: number; y: number };
/** 2D affine map, canvas order: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Mat = readonly [number, number, number, number, number, number];

export const apply = (m: Mat, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
/** `then` after `first`. */
export const compose = (then: Mat, first: Mat): Mat => [
  then[0] * first[0] + then[2] * first[1],
  then[1] * first[0] + then[3] * first[1],
  then[0] * first[2] + then[2] * first[3],
  then[1] * first[2] + then[3] * first[3],
  then[0] * first[4] + then[2] * first[5] + then[4],
  then[1] * first[4] + then[3] * first[5] + then[5],
];
export function invert(m: Mat): Mat {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
const scaleMat = (k: number): Mat => [k, 0, 0, k, 0, 0];
const rotate = (rad: number): Mat => [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];

export function bounds(pts: readonly Pt[]) {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function pointInPolygon(p: Pt, poly: readonly Pt[]) {
  let inside = false;
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const a = poly[i];
    const b = poly[k];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The part of a polygon on one side of the vertical line x = at (keep: "left" or "right"). */
function clipVertical(poly: readonly Pt[], at: number, keep: "left" | "right"): Pt[] {
  const inside = (p: Pt) => (keep === "left" ? p.x <= at : p.x >= at);
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) out.push({ x: at, y: a.y + ((b.y - a.y) * (at - a.x)) / (b.x - a.x) });
  }
  return out;
}

type PieceName = keyof typeof TEE_PATTERN;

/** A piece laid flat in design units, y down (as on screen), with its texture map. */
function flatPiece(name: PieceName) {
  const piece = TEE_PATTERN[name];
  const k = UNITS_PER_CLOTH;
  // texture (u, v up) → flat design units (y down)
  const fromTexture: Mat = [piece.su * k, 0, 0, -piece.sv * k, 0, 0];
  const outline = piece.outline.map(([u, v]) => apply(fromTexture, { x: u, y: v }));
  return { outline, toTexture: invert(fromTexture) };
}

/**
 * A body piece's landmarks: the shoulder points (outer ends of the shoulder seams), the underarm
 * points (where the armholes meet the side seams) and where the neckline crosses the middle.
 */
function bodyLandmarks(outline: readonly Pt[]) {
  const b = bounds(outline);
  const pick = (pts: Pt[], better: (p: Pt, m: Pt) => boolean) => pts.reduce((m, p) => (better(p, m) ? p : m));
  const top = outline.filter((p) => p.y < b.y + b.height * 0.15);
  const right = pick(top, (p, m) => p.x > m.x);
  const left = pick(top, (p, m) => p.x < m.x);
  // The armhole curves in below the shoulder; the underarm is where the body is widest again.
  const upper = outline.filter((p) => p.y > right.y && p.y < b.y + b.height * 0.5);
  const rightUnder = pick(upper, (p, m) => p.x > m.x);
  const leftUnder = pick(upper, (p, m) => p.x < m.x);
  const cx = b.x + b.width / 2;
  // The neckline is the highest edge crossing the middle line below the shoulder tops.
  let neck = { x: cx, y: b.y };
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const c = outline[(i + 1) % outline.length];
    if ((a.x - cx) * (c.x - cx) > 0 || a.x === c.x) continue;
    const y = a.y + ((c.y - a.y) * (cx - a.x)) / (c.x - a.x);
    if (y < b.y + b.height * 0.4 && y > neck.y) neck = { x: cx, y };
  }
  // The hem's corners: where the side seams end at the bottom.
  const bottom = outline.filter((p) => p.y > b.y + b.height * 0.85);
  const rightHem = pick(bottom, (p, m) => p.x > m.x);
  const leftHem = pick(bottom, (p, m) => p.x < m.x);
  return { left, right, leftUnder, rightUnder, leftHem, rightHem, neck };
}

/** The outline with the run between two of its points (the way that doesn't pass `keep`) cut to a straight line. */
function straighten(outline: readonly Pt[], from: Pt, to: Pt, keep: Pt) {
  const n = outline.length;
  const i = outline.indexOf(from);
  const j = outline.indexOf(to);
  const runPasses = (step: 1 | -1) => {
    for (let k = i; k !== j; k = (k + step + n) % n) if (outline[k] === keep) return true;
    return false;
  };
  const step = runPasses(1) ? -1 : 1;
  const out: Pt[] = [];
  // Carry on past `to` round to `from`: everything outside the cut run.
  for (let k = j; ; k = (k + step + n) % n) {
    out.push(outline[k]);
    if (k === i) break;
  }
  return out;
}

export type PartLayout = {
  part: PrintPart;
  /** The part as drawn on the view (design units): what the customer can design on. */
  outline: Pt[];
  /** The real fabric piece on the view: only ink inside it prints (the drawn outline adds a little at the armholes). */
  piece: Pt[];
  /** View → texture coordinates (u, v up) of the 3D tee. */
  toTexture: Mat;
  /** View → the part's own upright frame (design units, origin at its anchor: neckline middle or shoulder point). */
  toLocal: Mat;
  /** The fabric piece in the part's own frame. */
  local: Pt[];
};

/** A plain piece drawn on the flat view (hood, hem band, cuffs): no print goes on it. */
export type TrimLayout = { kind: "hood" | "band"; outline: Pt[] };

export type ViewLayout = {
  view: StudioView;
  width: number;
  height: number;
  parts: PartLayout[];
  /** Plain pieces: bands drawn under the editor, the hood over it (it lies on the back). */
  trims: TrimLayout[];
  /** The neckline drawn on the tee (empty where a hood covers it). */
  neck: Pt[];
  /** The body's side seams on this view, underarm to hem, as you look at it (left and right). */
  seams: { left: [Pt, Pt]; right: [Pt, Pt] };
};

function buildTeeView(view: StudioView): ViewLayout {
  const body = flatPiece(view);
  const marks = bodyLandmarks(body.outline);
  const parts: PartLayout[] = [];

  // Seen from the front the wearer's left sleeve is on your right; from the back, on your left.
  const sides = [
    { sleeve: view === "front" ? "leftSleeve" : "rightSleeve", onRight: true },
    { sleeve: view === "front" ? "rightSleeve" : "leftSleeve", onRight: false },
  ] as const;
  for (const { sleeve, onRight } of sides) {
    const flat = flatPiece(sleeve);
    const apex = flat.outline.reduce((m, p) => (p.y < m.y ? p : m));
    // This side's half of the sleeve, cut down its middle (the fold along the top of the arm).
    const half = clipVertical(flat.outline, apex.x, onRight ? "left" : "right");
    const corner = half.reduce((m, p) => (Math.abs(p.x - apex.x) > Math.abs(m.x - apex.x) ? p : m));
    // Turned so its cap runs along the armhole: top of the sleeve on the shoulder point, underarm towards the body's.
    const shoulder = onRight ? marks.right : marks.left;
    const under = onRight ? marks.rightUnder : marks.leftUnder;
    const turn = Math.atan2(under.y - shoulder.y, under.x - shoulder.x) - Math.atan2(corner.y - apex.y, corner.x - apex.x);
    const place = compose(translate(shoulder.x, shoulder.y), compose(rotate(turn), translate(-apex.x, -apex.y)));
    const part: PrintPart = view === "front" ? sleeve : sleeve === "leftSleeve" ? "leftSleeveBack" : "rightSleeveBack";
    const onView = half.map((p) => apply(place, p));
    // Drawn with a straight cap along the body's straightened armhole, so the two meet without a gap.
    const hem = half.filter((p) => p.x === apex.x).reduce((m, p) => (p.y > m.y ? p : m));
    const at = (p: Pt) => onView[half.indexOf(p)];
    parts.push({
      part,
      outline: straighten(onView, at(apex), at(corner), at(hem)),
      piece: onView,
      toTexture: compose(flat.toTexture, invert(place)),
      toLocal: compose(translate(-apex.x, -apex.y), invert(place)),
      local: half.map((p) => ({ x: p.x - apex.x, y: p.y - apex.y })),
    });
  }
  // The body drawn with straight armholes, so it meets the sleeves without gaps (the sleeves lie on top).
  const drawn = straighten(straighten(body.outline, marks.right, marks.rightUnder, marks.left), marks.left, marks.leftUnder, marks.right);
  parts.push({
    part: view,
    outline: drawn,
    piece: body.outline,
    toTexture: body.toTexture,
    toLocal: translate(-marks.neck.x, -marks.neck.y),
    local: body.outline.map((p) => ({ x: p.x - marks.neck.x, y: p.y - marks.neck.y })),
  });

  // Move everything so the view starts at the margin.
  const all = bounds(parts.flatMap((p) => p.outline));
  const shift = translate(MARGIN - all.x, MARGIN - all.y);
  const back = invert(shift);
  const shifted = parts.map((p) => ({
    ...p,
    outline: p.outline.map((q) => apply(shift, q)),
    piece: p.piece.map((q) => apply(shift, q)),
    toTexture: compose(p.toTexture, back),
    toLocal: compose(p.toLocal, back),
  }));
  // Neckline for the drawing: the body's edge between the shoulder points, over the top.
  const neck = neckline(body.outline, marks).map((q) => apply(shift, q));
  const at = (p: Pt) => apply(shift, p);
  const seams = { left: [at(marks.leftUnder), at(marks.leftHem)] as [Pt, Pt], right: [at(marks.rightUnder), at(marks.rightHem)] as [Pt, Pt] };
  return { view, width: all.width + MARGIN * 2, height: all.height + MARGIN * 2, parts: shifted, trims: [], neck, seams };
}

type ProjectedPattern = {
  span: number;
  atlas: Record<StudioView, { u0: number; v0: number; mirror: number }>;
  parts: Record<PrintPart, readonly (readonly [number, number])[]>;
  trims: Record<StudioView, Partial<Record<"hood" | "band", readonly (readonly (readonly [number, number])[])[]>>>;
};

/**
 * A garment seen flat from one side: its body and the two sleeve halves on that side, exactly where
 * they show from there (no pieces to fold on). Each point's texture coordinates come straight from
 * the projection, so the 3D garment takes the art from the side it faces.
 */
function buildProjectedView(data: ProjectedPattern, view: StudioView): ViewLayout {
  const k = UNITS_PER_CLOTH;
  const a = data.atlas[view];
  // view (x right, y up, scene units) → design units (y down); and design units → texture.
  const toFlat = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y]) => ({ x: x * k, y: -y * k }));
  const toTexture: Mat = [1 / (k * data.span), 0, 0, -1 / (k * data.span), a.u0, a.v0];
  const bodyName: PrintPart = view;
  const sleeves: PrintPart[] = view === "front" ? ["leftSleeve", "rightSleeve"] : ["leftSleeveBack", "rightSleeveBack"];
  const body = toFlat(data.parts[bodyName]);
  const marks = bodyLandmarks(body);
  const parts: PartLayout[] = sleeves.map((part) => {
    const outline = toFlat(data.parts[part]);
    // A sleeve's anchor: its point nearest the body's shoulder point on that side.
    const c = bounds(outline);
    const shoulder = c.x + c.width / 2 > marks.neck.x ? marks.right : marks.left;
    const anchor = outline.reduce((m, p) => (Math.hypot(p.x - shoulder.x, p.y - shoulder.y) < Math.hypot(m.x - shoulder.x, m.y - shoulder.y) ? p : m));
    return { part, outline, piece: outline, toTexture, toLocal: translate(-anchor.x, -anchor.y), local: outline.map((p) => ({ x: p.x - anchor.x, y: p.y - anchor.y })) };
  });
  parts.push({
    part: bodyName,
    outline: body,
    piece: body,
    toTexture,
    toLocal: translate(-marks.neck.x, -marks.neck.y),
    local: body.map((p) => ({ x: p.x - marks.neck.x, y: p.y - marks.neck.y })),
  });
  const trims: TrimLayout[] = (["band", "hood"] as const).flatMap((kind) => (data.trims[view][kind] ?? []).map((l) => ({ kind, outline: toFlat(l) })));

  const all = bounds([...parts.flatMap((p) => p.outline), ...trims.flatMap((t) => t.outline)]);
  const shift = translate(MARGIN - all.x, MARGIN - all.y);
  const back = invert(shift);
  const at = (p: Pt) => apply(shift, p);
  return {
    view,
    width: all.width + MARGIN * 2,
    height: all.height + MARGIN * 2,
    parts: parts.map((p) => ({ ...p, outline: p.outline.map(at), piece: p.piece.map(at), toTexture: compose(p.toTexture, back), toLocal: compose(p.toLocal, back) })),
    trims: trims.map((t) => ({ ...t, outline: t.outline.map(at) })),
    neck: [],
    seams: { left: [at(marks.leftUnder), at(marks.leftHem)], right: [at(marks.rightUnder), at(marks.rightHem)] },
  };
}

/** The run of the body outline from one shoulder point to the other across the neck. */
function neckline(outline: readonly Pt[], marks: { left: Pt; right: Pt }) {
  const i = outline.indexOf(marks.left);
  const j = outline.indexOf(marks.right);
  const forward: Pt[] = [];
  for (let k = i; ; k = (k + 1) % outline.length) {
    forward.push(outline[k]);
    if (k === j) break;
  }
  const backward: Pt[] = [];
  for (let k = i; ; k = (k - 1 + outline.length) % outline.length) {
    backward.push(outline[k]);
    if (k === j) break;
  }
  // The shorter way round is over the shoulders, not down the sides and along the hem.
  const len = (pts: Pt[]) => pts.reduce((s, p, n) => (n ? s + Math.hypot(p.x - pts[n - 1].x, p.y - pts[n - 1].y) : 0), 0);
  return len(forward) < len(backward) ? forward : backward;
}

const CACHE = new Map<Garment, Record<StudioView, ViewLayout>>();
function layouts(g: Garment): Record<StudioView, ViewLayout> {
  let l = CACHE.get(g);
  if (!l) {
    const data = (g === "hoodie" ? HOODIE_PATTERN : SWEATSHIRT_PATTERN) as unknown as ProjectedPattern;
    const build = (view: StudioView) => (g === "tee" ? buildTeeView(view) : buildProjectedView(data, view));
    l = { front: build("front"), back: build("back") };
    CACHE.set(g, l);
  }
  return l;
}

export const viewLayout = (g: Garment, view: StudioView) => layouts(g)[view];
export const partLayout = (g: Garment, part: PrintPart) => layouts(g)[partView(part)].parts.find((p) => p.part === part)!;

/** The print part under a point of a view (sleeves lie over the body), or null off the garment. */
export function partAt(g: Garment, view: StudioView, p: Pt): PrintPart | null {
  return layouts(g)[view].parts.find((part) => pointInPolygon(p, part.outline))?.part ?? null;
}

/** The view point for a spot on the 3D garment's texture (u, v up), or null when it isn't on a printable piece. */
export function fromTexture(g: Garment, uv: Pt): { view: StudioView; part: PrintPart; point: Pt } | null {
  for (const view of STUDIO_VIEWS) {
    for (const part of layouts(g)[view].parts) {
      const point = apply(invert(part.toTexture), uv);
      if (pointInPolygon(point, part.outline)) return { view, part: part.part, point };
    }
  }
  return null;
}

// ——— Round the tee: from one side to the other ———

/** The map (turn, scale, move; never a mirror) that lays the segment p1→p2 on q1→q2. */
export function segmentMap(p1: Pt, p2: Pt, q1: Pt, q2: Pt): Mat {
  const a = Math.atan2(q2.y - q1.y, q2.x - q1.x) - Math.atan2(p2.y - p1.y, p2.x - p1.x);
  const k = Math.hypot(q2.x - q1.x, q2.y - q1.y) / Math.hypot(p2.x - p1.x, p2.y - p1.y);
  return compose(translate(q1.x, q1.y), compose(compose(scaleMat(k), rotate(a)), translate(-p1.x, -p1.y)));
}

/**
 * Art that runs off one side of the flat tee and onto the other side of the real tee: `mat` takes
 * a point of the `from` view to where it lands on the `part` of the other view.
 *
 * Over the top of a sleeve the front and back halves are one piece of fabric, so art carries on
 * exactly. Round the sides the front and back are sewn together: art past a side seam of the front
 * carries on from the matching side seam of the back (the wearer's left on your right from the
 * front, on your left from the back), lined up from the underarm to the hem.
 */
export type Wrap = { from: StudioView; to: StudioView; part: PrintPart; mat: Mat };

function buildWraps(g: Garment): Wrap[] {
  const out: Wrap[] = [];
  const T = (part: PrintPart) => partLayout(g, part).toTexture;
  // Over the top of a tee sleeve the halves are one piece of fabric. (A projected garment's sleeve
  // halves are drawn from two sides, so art doesn't carry over them.)
  if (g === "tee")
    for (const [front, back] of [["leftSleeve", "leftSleeveBack"], ["rightSleeve", "rightSleeveBack"]] as const) {
      out.push({ from: "front", to: "back", part: back, mat: compose(invert(T(back)), T(front)) });
      out.push({ from: "back", to: "front", part: front, mat: compose(invert(T(front)), T(back)) });
    }
  const f = layouts(g).front.seams;
  const b = layouts(g).back.seams;
  // The wearer's left side: your right on the front, your left on the back (and the other way round).
  for (const [fs, bs] of [[f.right, b.left], [f.left, b.right]] as const) {
    out.push({ from: "front", to: "back", part: "back", mat: segmentMap(fs[0], fs[1], bs[0], bs[1]) });
    out.push({ from: "back", to: "front", part: "front", mat: segmentMap(bs[0], bs[1], fs[0], fs[1]) });
  }
  return out;
}

const WRAPS = new Map<Garment, Wrap[]>();
/** Art from the other side that carries on onto this view. */
export function wrapsInto(g: Garment, view: StudioView) {
  if (!WRAPS.has(g)) WRAPS.set(g, buildWraps(g));
  return WRAPS.get(g)!.filter((w) => w.to === view);
}

// ——— Sizes ———

/** Width of the front body piece in design units: it matches the size chart's chest width. */
export const bodyWidthUnits = (g: Garment) => bounds(layouts(g).front.parts.find((p) => p.part === "front")!.outline).width;

/** Centimetres per design unit on a size's garment (the size chart's chest width across the front). */
export function cmPerUnit(g: Garment, size: string) {
  const row = sizeChart.find((r) => r.size === size) ?? sizeChart[Math.floor(sizeChart.length / 2)];
  return row.chest / bodyWidthUnits(g);
}

/** A middle size used when none is chosen (and for designs from before sizes mattered). */
export const REFERENCE_SIZE = "6-7";

// ——— Print files ———

export const PRINT_DPI = 300;
/** Phones can't draw bigger canvases (iOS: 16.7 million pixels); big prints use fewer dots per inch. */
export const MAX_PRINT_PIXELS = 16_000_000;
/** The lowest resolution a print file may be saved at. */
export const MIN_FILE_DPI = 150;

export type Placement = {
  /** Left and top of the print, cm from the part's anchor (body: middle of the neckline; sleeve: shoulder point), x to the right and y down as the part lies flat. */
  x: number;
  y: number;
  width: number;
  height: number;
  dpi: number;
};

/** The resolution a print of this size is saved at: 300 DPI, less for very big prints. */
export function printDpiFor(widthCm: number, heightCm: number) {
  const inches = (widthCm / 2.54) * (heightCm / 2.54);
  return Math.max(MIN_FILE_DPI, Math.min(PRINT_DPI, Math.floor(Math.sqrt(MAX_PRINT_PIXELS / inches))));
}

/** Pixel size of a placement's print file. */
export const placementPx = (p: Placement) => ({ width: Math.max(1, Math.round((p.width / 2.54) * p.dpi)), height: Math.max(1, Math.round((p.height / 2.54) * p.dpi)) });

/** Whether a placement lies on its part for a size (within a millimetre). */
export function placementFits(g: Garment, part: PrintPart, size: string, p: Placement) {
  const b = bounds(partLayout(g, part).local);
  const k = cmPerUnit(g, size);
  const slack = 0.1;
  return (
    p.width > 0 &&
    p.height > 0 &&
    p.dpi >= MIN_FILE_DPI &&
    p.dpi <= PRINT_DPI &&
    p.x >= b.x * k - slack &&
    p.y >= b.y * k - slack &&
    p.x + p.width <= (b.x + b.width) * k + slack &&
    p.y + p.height <= (b.y + b.height) * k + slack
  );
}


/** Where the art for a part's print file comes from: view design units → print file pixels. */
export function printTransform(g: Garment, part: PrintPart, p: Placement, size: string): Mat {
  const k = cmPerUnit(g, size);
  const pxPerUnit = (p.dpi / 2.54) * k;
  return compose(scaleMat(pxPerUnit), compose(translate(-p.x / k, -p.y / k), partLayout(g, part).toLocal));
}

/** View design units → pixels of a square texture `px` wide on the 3D garment. */
export const textureTransform = (g: Garment, part: PrintPart, px: number): Mat => compose(scaleMat(px), partLayout(g, part).toTexture);

export type Box = { x: number; y: number; width: number; height: number };

/**
 * Which parts of a view have ink, and where, from a small transparent render of the view
 * (RGBA pixels, `unitsPerPx` design units per pixel). Returns each inked part's box in its own frame
 * (design units), a little padded and kept on the piece.
 */
export function measureInk(g: Garment, view: StudioView, rgba: ArrayLike<number>, width: number, height: number, unitsPerPx: number): Partial<Record<PrintPart, Box>> {
  const found: Partial<Record<PrintPart, { x0: number; y0: number; x1: number; y1: number }>> = {};
  const parts = layouts(g)[view].parts;
  const half = unitsPerPx / 2;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      if (rgba[(py * width + px) * 4 + 3] < 8) continue;
      const p = { x: (px + 0.5) * unitsPerPx, y: (py + 0.5) * unitsPerPx };
      const part = parts.find((q) => pointInPolygon(p, q.piece));
      if (!part) continue;
      const l = apply(part.toLocal, p);
      const b = (found[part.part] ??= { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
      // The pixel's whole footprint, turned into the part's frame (sleeves lie at an angle).
      const r = half * Math.SQRT2;
      b.x0 = Math.min(b.x0, l.x - r);
      b.y0 = Math.min(b.y0, l.y - r);
      b.x1 = Math.max(b.x1, l.x + r);
      b.y1 = Math.max(b.y1, l.y + r);
    }
  }
  const out: Partial<Record<PrintPart, Box>> = {};
  for (const [part, b] of Object.entries(found) as [PrintPart, NonNullable<(typeof found)[PrintPart]>][]) {
    const piece = bounds(partLayout(g, part).local);
    const x0 = Math.max(piece.x, b.x0 - unitsPerPx);
    const y0 = Math.max(piece.y, b.y0 - unitsPerPx);
    const x1 = Math.min(piece.x + piece.width, b.x1 + unitsPerPx);
    const y1 = Math.min(piece.y + piece.height, b.y1 + unitsPerPx);
    if (x1 > x0 && y1 > y0) out[part] = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  return out;
}

/** A part's print placement for a size, from its inked box (design units in the part's frame). */
export function placementFor(g: Garment, box: Box, size: string): Placement {
  const k = cmPerUnit(g, size);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const width = r(box.width * k);
  const height = r(box.height * k);
  return { x: r(box.x * k), y: r(box.y * k), width, height, dpi: printDpiFor(width, height) };
}

/** The print resolution of a picture drawn at `scale` (picture pixels per design unit) on a size's tee. */
export function teeDpi(g: Garment, scale: number, size: string) {
  return Math.round(2.54 / (scale * cmPerUnit(g, size)));
}

/** The middle of the chest on a view, where new layers go: roughly the old 25 × 30 cm area. */
export function chestBox(g: Garment, view: StudioView): Box {
  const body = layouts(g)[view].parts.find((p) => p.part === view)!;
  const b = bounds(body.piece);
  const neck = apply(invert(body.toLocal), { x: 0, y: 0 });
  const width = b.width * 0.62;
  // On the back, below a hood lying there.
  const hood = layouts(g)[view].trims.filter((t) => t.kind === "hood").flatMap((t) => t.outline);
  const below = hood.length ? Math.max(...hood.filter((p) => Math.abs(p.x - neck.x) < width / 2).map((p) => p.y)) + 16 : -Infinity;
  const top = Math.max(view === "front" ? neck.y + 40 : b.y + b.height * 0.12, below);
  return { x: neck.x - width / 2, y: top, width, height: width * 1.2 };
}
