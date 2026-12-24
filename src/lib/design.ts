/**
 * Rules for saving Studio designs, shared by the browser and the server (no I/O here).
 *
 * A saved design is: one print PNG per print part that has ink (the front or back body, a sleeve's
 * front or back half; bucket `print-files`), a small tee preview and the layer pictures (bucket
 * `uploads`), and the editor scene in `designs.canvas_json` where every picture is referred to as
 * "asset:<n>" instead of a URL. The scene has the two whole-tee views (`layout: "tee"`) and where
 * each print file goes on its part (`prints`, centimetres for the design's size). Designs saved
 * before the whole-tee Studio have four fixed print areas instead (no `layout`); they still open.
 */
import { isGarment, type Garment } from "./garments";
import { STUDIO_SIDES, UNITS_PER_CM, type StudioSide } from "./studio";
import {
  apply,
  bounds,
  chestBox,
  cmPerUnit,
  invert,
  isPrintPart,
  partLayout,
  placementFits,
  PRINT_PARTS,
  STUDIO_VIEWS,
  type Placement,
  type PrintPart,
} from "./tee-pattern";

/** Designs no order uses are deleted after this many days (CLAUDE.md: uploads kept 30 days). */
export const DESIGN_KEEP_DAYS = 30;
/** Uploads that never finished are removed after a day. */
export const UNFINISHED_KEEP_HOURS = 24;
export const DAILY_SAVE_LIMIT = 20;
export const DAILY_SAVE_IP_LIMIT = 60;
export const MAX_ASSETS = 12;
export const MAX_OBJECTS_PER_SIDE = 30;
/** The scene without pictures is small: text, positions and asset references. */
export const MAX_SCENE_CHARS = 200_000;

export const PRINT_BUCKET = "print-files";
export const UPLOADS_BUCKET = "uploads";

export type AssetType = "png" | "jpeg";
export type FileRole = "print" | "preview" | "asset";
export type PlannedFile = { bucket: string; path: string; contentType: string; role: FileRole; part?: PrintPart; index?: number };

export type SceneObject = Record<string, unknown> & { type?: string; src?: string; visible?: boolean };
export type SideScene = { version?: string; objects: SceneObject[] };
export type DesignScene = {
  /** "tee": the whole-tee Studio (sides are the front and back views). Missing: the old four print areas. */
  layout?: "tee";
  /** What it is printed on (whole-garment designs; missing: the tee). */
  garment?: Garment;
  sides: Partial<Record<StudioSide, SideScene>>;
  /** Where each print file goes on its part (whole-tee designs). */
  prints?: Partial<Record<PrintPart, Placement>>;
};

/** The garment a scene is designed on (designs from before there was a choice are tees). */
export const garmentOf = (scene: Pick<DesignScene, "garment"> | null | undefined): Garment => (isGarment(scene?.garment) ? scene.garment : "tee");

/** Print parts in a fixed order (print_paths keys: whole-tee parts, or the old areas, which share their names). */
export const printPartsOf = (paths: Record<string, unknown> | null | undefined): PrintPart[] => PRINT_PARTS.filter((p) => !!paths?.[p]);

/** Where each file of a design goes. Paths start with the design id so a design's files can be listed and removed together. */
export function planDesignFiles(designId: string, printParts: PrintPart[], assets: AssetType[]): PlannedFile[] {
  return [
    ...printParts.map((part): PlannedFile => ({ bucket: PRINT_BUCKET, path: `${designId}/${part}.png`, contentType: "image/png", role: "print", part })),
    { bucket: UPLOADS_BUCKET, path: `${designId}/preview.jpg`, contentType: "image/jpeg", role: "preview" },
    ...assets.map(
      (type, index): PlannedFile => ({
        bucket: UPLOADS_BUCKET,
        path: `${designId}/assets/${index}.${type === "png" ? "png" : "jpg"}`,
        contentType: `image/${type}`,
        role: "asset",
        index,
      }),
    ),
  ];
}

const ASSET_REF = /^asset:(\d+)$/;
const OBJECT_TYPES = new Set(["image", "itext", "i-text", "text", "textbox"]);
const isImage = (o: SceneObject) => String(o.type).toLowerCase() === "image";

/** Sides (views, or old areas) with at least one visible layer. */
export function printSidesOf(scene: DesignScene): StudioSide[] {
  return STUDIO_SIDES.filter((s) => scene.sides[s]?.objects.some((o) => o.visible !== false));
}

export type SceneProblem = "too_big" | "bad_scene" | "too_many_layers" | "bad_asset" | "empty" | "sides_mismatch";

/**
 * Check a whole-tee scene sent by the browser before it is stored: the front and back views only,
 * known layer types only, pictures only as references to this design's uploaded assets, a print
 * placement for exactly the uploaded print parts, each on its part for the garment's size, and at
 * least one side with visible layers.
 */
export function checkScene(raw: unknown, assetCount: number, printParts: PrintPart[], size: string): { ok: true; scene: DesignScene } | { ok: false; problem: SceneProblem } {
  let text: string;
  try {
    text = JSON.stringify(raw);
  } catch {
    return { ok: false, problem: "bad_scene" };
  }
  if (!text || text.length > MAX_SCENE_CHARS) return { ok: false, problem: text ? "too_big" : "bad_scene" };
  if (!raw || typeof raw !== "object") return { ok: false, problem: "bad_scene" };
  const r = raw as Record<string, unknown>;
  if (r.layout !== "tee" || typeof r.sides !== "object" || r.sides === null || typeof r.prints !== "object" || r.prints === null) return { ok: false, problem: "bad_scene" };
  if (r.garment !== undefined && !isGarment(r.garment)) return { ok: false, problem: "bad_scene" };
  const garment = garmentOf(r as DesignScene);

  const sides = r.sides as Record<string, unknown>;
  const scene: DesignScene = { layout: "tee", garment, sides: {}, prints: {} };
  for (const key of Object.keys(sides)) {
    if (!(STUDIO_VIEWS as readonly string[]).includes(key)) return { ok: false, problem: "bad_scene" };
    const side = sides[key] as SideScene | null;
    if (!side || !Array.isArray(side.objects)) return { ok: false, problem: "bad_scene" };
    if (side.objects.length > MAX_OBJECTS_PER_SIDE) return { ok: false, problem: "too_many_layers" };
    for (const o of side.objects) {
      if (!o || typeof o !== "object" || !OBJECT_TYPES.has(String(o.type).toLowerCase())) return { ok: false, problem: "bad_scene" };
      if (isImage(o)) {
        const m = typeof o.src === "string" ? ASSET_REF.exec(o.src) : null;
        if (!m || Number(m[1]) >= assetCount) return { ok: false, problem: "bad_asset" };
      } else if ("src" in o) {
        return { ok: false, problem: "bad_scene" };
      }
    }
    scene.sides[key as StudioSide] = side;
  }

  const visible = printSidesOf(scene);
  if (visible.length === 0) return { ok: false, problem: "empty" };
  const prints = r.prints as Record<string, unknown>;
  const keys = Object.keys(prints);
  if (keys.length === 0 || !keys.every(isPrintPart) || keys.length !== printParts.length || !printParts.every((p) => keys.includes(p))) {
    return { ok: false, problem: "sides_mismatch" };
  }
  for (const part of printParts) {
    const p = prints[part] as Record<string, unknown> | null;
    const placement: Placement | null =
      p && ["x", "y", "width", "height", "dpi"].every((k) => typeof p[k] === "number" && Number.isFinite(p[k]))
        ? { x: p.x as number, y: p.y as number, width: p.width as number, height: p.height as number, dpi: p.dpi as number }
        : null;
    // A part may print from the other side's layers too (art carries on over a sleeve or round a side seam).
    if (!placement || !placementFits(garment, part, size, placement)) return { ok: false, problem: "bad_scene" };
    scene.prints![part] = placement;
  }
  return { ok: true, scene };
}

/**
 * An old four-area design as a whole-tee scene, for reopening it in the Studio: the front and back
 * prints go on the chest and upper back at their real size, each sleeve print on its sleeve.
 */
export function toTeeScene(scene: DesignScene, size: string): DesignScene {
  if (scene.layout === "tee") return scene;
  const k = 1 / UNITS_PER_CM / cmPerUnit("tee", size);
  const move = (o: SceneObject, dx: number, dy: number): SceneObject => ({
    ...o,
    left: dx + (Number(o.left) || 0) * k,
    top: dy + (Number(o.top) || 0) * k,
    scaleX: (Number(o.scaleX) || 1) * k,
    scaleY: (Number(o.scaleY) || 1) * k,
  });
  const out: DesignScene = { layout: "tee", sides: { front: { objects: [] }, back: { objects: [] } } };
  for (const view of STUDIO_VIEWS) {
    const old = scene.sides[view];
    if (!old) continue;
    const box = chestBox("tee", view);
    // The old area was 25 cm wide: centred on the chest box.
    const dx = box.x + box.width / 2 - (25 * UNITS_PER_CM * k) / 2;
    out.sides[view] = { version: old.version, objects: [...out.sides[view]!.objects, ...old.objects.map((o) => move(o, dx, box.y))] };
  }
  for (const sleeve of ["leftSleeve", "rightSleeve"] as const) {
    const old = scene.sides[sleeve];
    if (!old?.objects.length) continue;
    // The old 8 × 8 cm square, centred on the sleeve's front half.
    const layout = partLayout("tee", sleeve);
    const b = bounds(layout.local);
    const centre = apply(invert(layout.toLocal), { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    const half = (8 * UNITS_PER_CM * k) / 2;
    const front = out.sides.front!;
    out.sides.front = { version: front.version ?? old.version, objects: [...front.objects, ...old.objects.map((o) => move(o, centre.x - half, centre.y - half))] };
  }
  return out;
}

/** The scene with asset references swapped for (signed) URLs, ready for the editor to load. */
export function resolveScene(scene: DesignScene, assetUrls: string[]): DesignScene {
  const sides: DesignScene["sides"] = {};
  for (const s of STUDIO_SIDES) {
    const side = scene.sides[s];
    if (!side) continue;
    sides[s] = {
      ...side,
      objects: side.objects.map((o) => {
        const m = isImage(o) && typeof o.src === "string" ? ASSET_REF.exec(o.src) : null;
        return m ? { ...o, src: assetUrls[Number(m[1])] ?? "", crossOrigin: "anonymous" } : o;
      }),
    };
  }
  return { ...scene, sides };
}

type DesignRow = { id: string; created_at: string; saved_at: string | null; status: string };

/**
 * Designs the daily clean-up removes: uploads that never finished after a day, and drafts no
 * order uses after DESIGN_KEEP_DAYS. Designs on an order (any status but draft) are kept.
 */
export function expiredDesigns(rows: DesignRow[], usedByOrders: Set<string>, now = new Date()): string[] {
  const age = (r: DesignRow) => now.getTime() - new Date(r.created_at).getTime();
  return rows
    .filter((r) => {
      if (usedByOrders.has(r.id) || r.status !== "draft") return false;
      if (!r.saved_at) return age(r) > UNFINISHED_KEEP_HOURS * 3600_000;
      return age(r) > DESIGN_KEEP_DAYS * 86_400_000;
    })
    .map((r) => r.id);
}
