/**
 * Rules for saving Studio designs, shared by the browser and the server (no I/O here).
 *
 * A saved design is: one print PNG per side that has visible layers (bucket `print-files`), a small
 * tee preview and the layer pictures (bucket `uploads`), and the editor scene in `designs.canvas_json`
 * where every picture is referred to as "asset:<n>" instead of a URL.
 */
import { STUDIO_SIDES, type StudioSide } from "./studio";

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
export type PlannedFile = { bucket: string; path: string; contentType: string; role: FileRole; side?: StudioSide; index?: number };

export type SceneObject = Record<string, unknown> & { type?: string; src?: string; visible?: boolean };
export type SideScene = { version?: string; objects: SceneObject[] };
export type DesignScene = { sides: Partial<Record<StudioSide, SideScene>> };

/** Where each file of a design goes. Paths start with the design id so a design's files can be listed and removed together. */
export function planDesignFiles(designId: string, printSides: StudioSide[], assets: AssetType[]): PlannedFile[] {
  return [
    ...printSides.map((side): PlannedFile => ({ bucket: PRINT_BUCKET, path: `${designId}/${side}.png`, contentType: "image/png", role: "print", side })),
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

/** Sides that print: those with at least one visible layer. */
export function printSidesOf(scene: DesignScene): StudioSide[] {
  return STUDIO_SIDES.filter((s) => scene.sides[s]?.objects.some((o) => o.visible !== false));
}

export type SceneProblem = "too_big" | "bad_scene" | "too_many_layers" | "bad_asset" | "empty" | "sides_mismatch";

/**
 * Check a scene sent by the browser before it is stored: known layer types only, pictures only
 * as references to this design's uploaded assets, and print files for exactly the visible sides.
 */
export function checkScene(raw: unknown, assetCount: number, printSides: StudioSide[]): { ok: true; scene: DesignScene } | { ok: false; problem: SceneProblem } {
  let text: string;
  try {
    text = JSON.stringify(raw);
  } catch {
    return { ok: false, problem: "bad_scene" };
  }
  if (!text || text.length > MAX_SCENE_CHARS) return { ok: false, problem: text ? "too_big" : "bad_scene" };
  if (!raw || typeof raw !== "object" || !("sides" in raw) || typeof raw.sides !== "object" || raw.sides === null) return { ok: false, problem: "bad_scene" };

  const sides = raw.sides as Record<string, unknown>;
  const scene: DesignScene = { sides: {} };
  for (const key of Object.keys(sides)) {
    if (!(STUDIO_SIDES as readonly string[]).includes(key)) return { ok: false, problem: "bad_scene" };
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
  if (visible.join() !== [...printSides].sort((a, b) => STUDIO_SIDES.indexOf(a) - STUDIO_SIDES.indexOf(b)).join()) return { ok: false, problem: "sides_mismatch" };
  return { ok: true, scene };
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
  return { sides };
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
