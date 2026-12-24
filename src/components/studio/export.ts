import { FabricImage, IText, StaticCanvas, type TMat2D } from "fabric";
import type { AssetType, DesignScene, SceneObject, SideScene } from "@/lib/design";
import type { Garment } from "@/lib/garments";
import { setPngDpi } from "@/lib/png";
import {
  apply,
  measureInk,
  placementFor,
  placementPx,
  printTransform,
  STUDIO_VIEWS,
  viewLayout,
  wrapsInto,
  type Mat,
  type Placement,
  type PrintPart,
  type Pt,
  type StudioView,
} from "@/lib/tee-pattern";
import { resolveColor } from "./color";
import { composeSide, hasInk, type DrawSide } from "./compose";

export type ExportedDesign = {
  prints: Partial<Record<PrintPart, Blob>>;
  assets: { type: AssetType; blob: Blob }[];
  preview: Blob;
  /** Scene with every picture as "asset:<n>", as stored in designs.canvas_json. */
  scene: DesignScene;
};

const PREVIEW_WIDTH = 600;

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't encode the image"))), type, quality));
}

/** A layer picture at its own resolution: photos as JPEG (smaller), drawings and stickers as PNG (transparency). */
async function encodeAsset(el: HTMLImageElement | HTMLCanvasElement, type: AssetType): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = el instanceof HTMLImageElement ? el.naturalWidth : el.width;
  c.height = el instanceof HTMLImageElement ? el.naturalHeight : el.height;
  const ctx = c.getContext("2d")!;
  if (type === "jpeg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(el, 0, 0);
  return toBlob(c, `image/${type}`, type === "jpeg" ? 0.92 : undefined);
}

/** Ink is found on a copy of each side with one pixel per this many design units (as in the editor). */
const INK_UNITS_PER_PX = 4;

function polygonPath(ctx: CanvasRenderingContext2D, pts: readonly Pt[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
}

/** Draw a side's scene through a transform (design units → pixels) on a canvas `width` × `height`. */
function render(canvas: StaticCanvas, width: number, height: number, m: Mat) {
  canvas.setDimensions({ width, height });
  canvas.setViewportTransform([...m] as TMat2D);
  canvas.renderAll();
  return canvas.getElement();
}

/**
 * The flat tee in its colour with the front's art (or the back's, when only the back prints), as a
 * small JPEG for the cart, the account page and the team.
 */
async function drawPreview(g: Garment, view: StudioView, art: HTMLCanvasElement, teeColor: string): Promise<Blob> {
  const l = viewLayout(g, view);
  const k = PREVIEW_WIDTH / l.width;
  const c = document.createElement("canvas");
  c.width = PREVIEW_WIDTH;
  c.height = Math.round(l.height * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = resolveColor("var(--color-mist)");
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(k, k);
  ctx.beginPath();
  for (const p of l.parts) polygonPath(ctx, p.outline);
  ctx.fillStyle = resolveColor(teeColor);
  ctx.fill("nonzero");
  ctx.save();
  ctx.clip("nonzero");
  ctx.drawImage(art, 0, 0, l.width, l.height);
  ctx.restore();
  ctx.lineJoin = "round";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#000";
  for (const p of l.parts) {
    ctx.beginPath();
    polygonPath(ctx, p.outline);
    ctx.stroke();
  }
  return toBlob(c, "image/jpeg", 0.85);
}

/**
 * Everything a saved design needs, made in the browser from the editor's two sides: a transparent
 * PNG for each print part with ink (cropped to the ink, trimmed to the fabric piece, at 300 DPI, or
 * less for very big prints, for the chosen tee size), the layer pictures, a preview and the scene
 * with picture references and print placements. Parts are drawn one at a time to keep memory down on phones.
 */
export async function exportDesign(scenes: Record<StudioView, string>, teeColor: string, size: string, garment: Garment = "tee"): Promise<ExportedDesign> {
  const prints: ExportedDesign["prints"] = {};
  const placements: Partial<Record<PrintPart, Placement>> = {};
  const assets: ExportedDesign["assets"] = [];
  const assetIndex = new Map<HTMLImageElement | HTMLCanvasElement, number>();
  const scene: DesignScene = { layout: "tee", garment, sides: {}, prints: placements };
  let preview: { view: StudioView; art: HTMLCanvasElement } | null = null;
  // Each side's layers, ready to draw (both sides at once: art can carry on from one to the other).
  const canvases: Partial<Record<StudioView, StaticCanvas>> = {};

  try {
    for (const view of STUDIO_VIEWS) {
      const parsed = JSON.parse(scenes[view]) as SideScene;
      if (parsed.objects.length === 0) continue;
      const l = viewLayout(garment, view);
      const canvas = new StaticCanvas(undefined, { width: l.width, height: l.height, enableRetinaScaling: false, renderOnAddRemove: false });
      canvases[view] = canvas;
      await canvas.loadFromJSON(scenes[view]);
      // As in the editor: text drawn without the per-object cache, so no letter is trimmed.
      for (const o of canvas.getObjects()) if (o instanceof IText) o.objectCaching = false;

      // Same order as the saved JSON: swap each inline picture for an asset reference.
      const objects: SceneObject[] = parsed.objects.map((o) => ({ ...o }));
      const live = canvas.getObjects();
      for (let i = 0; i < live.length; i++) {
        const obj = live[i];
        if (!(obj instanceof FabricImage)) continue;
        const el = obj.getElement() as HTMLImageElement | HTMLCanvasElement;
        let n = assetIndex.get(el);
        if (n === undefined) {
          // Photos are JPEG, except once their background is removed: that needs PNG's transparency.
          const tag = obj as { layerKind?: string; cutOut?: boolean };
          const type: AssetType = tag.layerKind === "photo" && !tag.cutOut ? "jpeg" : "png";
          n = assets.push({ type, blob: await encodeAsset(el, type) }) - 1;
          assetIndex.set(el, n);
        }
        objects[i].src = `asset:${n}`;
      }
      scene.sides[view] = { version: parsed.version, objects };
    }

    const visible = (v: StudioView) => !!canvases[v]?.getObjects().some((o) => o.visible !== false);
    const draw: DrawSide = (v, ctx, m) => {
      const c = canvases[v];
      if (!c || !visible(v)) return;
      const el = render(c, ctx.canvas.width, ctx.canvas.height, m);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(el, 0, 0);
    };
    const blank = (w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    };

    for (const view of STUDIO_VIEWS) {
      const l = viewLayout(garment, view);
      const small = 1 / INK_UNITS_PER_PX;
      const sw = Math.ceil(l.width * small);
      const sh = Math.ceil(l.height * small);
      // Art from the other side that carries on onto this one (over a sleeve, round a side seam), if any.
      const wraps = wrapsInto(garment, view).filter((w) => {
        if (!visible(w.from)) return false;
        const c = blank(sw, sh);
        composeSide(garment, c.getContext("2d")!, view, [small, 0, 0, small, 0, 0], draw, { own: false, wraps: [w] });
        return hasInk(c);
      });
      if (!visible(view) && wraps.length === 0) continue;

      // Where the ink is, part by part.
      const inkEl = blank(sw, sh);
      composeSide(garment, inkEl.getContext("2d")!, view, [small, 0, 0, small, 0, 0], draw, { own: visible(view), wraps });
      const ink = measureInk(garment, view, inkEl.getContext("2d")!.getImageData(0, 0, sw, sh).data, sw, sh, l.width / sw);

      for (const part of l.parts.map((p) => p.part)) {
        const box = ink[part];
        if (!box) continue;
        const placement = placementFor(garment, box, size);
        const px = placementPx(placement);
        const m = printTransform(garment, part, placement, size);
        // Usually just this side's layers, drawn straight into the print; with art carried on from the other side, both.
        let el: HTMLCanvasElement;
        if (wraps.length === 0) el = render(canvases[view]!, px.width, px.height, m);
        else {
          el = blank(px.width, px.height);
          composeSide(garment, el.getContext("2d")!, view, m, draw, { own: visible(view), wraps });
        }
        // Only what is on the fabric piece prints.
        const ctx = el.getContext("2d")!;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "destination-in";
        ctx.beginPath();
        polygonPath(ctx, l.parts.find((p) => p.part === part)!.piece.map((q) => apply(m, q)));
        ctx.fill();
        ctx.restore();
        const png = await toBlob(el, "image/png");
        prints[part] = new Blob([setPngDpi(new Uint8Array(await png.arrayBuffer()), placement.dpi) as Uint8Array<ArrayBuffer>], { type: "image/png" });
        placements[part] = placement;
      }

      // The front shows on the preview when it has art (it is drawn first), else the back.
      if (!preview) {
        const k = PREVIEW_WIDTH / l.width;
        const art = blank(PREVIEW_WIDTH, Math.round(l.height * k));
        composeSide(garment, art.getContext("2d")!, view, [k, 0, 0, k, 0, 0], draw, { own: visible(view), wraps });
        preview = { view, art };
      }
    }
  } finally {
    for (const c of Object.values(canvases)) void c.dispose();
  }

  if (Object.keys(prints).length === 0 || !preview) throw new Error("Nothing to print");
  return { prints, assets, preview: await drawPreview(garment, preview.view, preview.art, teeColor), scene };
}
