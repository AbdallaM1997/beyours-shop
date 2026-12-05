import { FabricImage, StaticCanvas } from "fabric";
import { TEE_COLLAR, TEE_PATH } from "@/components/ui/TeeShape";
import { printSidesOf, type AssetType, type DesignScene, type SceneObject, type SideScene } from "@/lib/design";
import { setPngDpi } from "@/lib/png";
import { PRINT_AREA_ON_TEE, PRINT_DPI, PRINT_MULTIPLIER, printPx, STUDIO_SIDES, TEE_VIEWBOX, type StudioSide } from "@/lib/studio";
import { resolveColor } from "./color";

export type ExportedDesign = {
  prints: Partial<Record<StudioSide, Blob>>;
  assets: { type: AssetType; blob: Blob }[];
  preview: Blob;
  /** Scene with every picture as "asset:<n>", as stored in designs.canvas_json. */
  scene: DesignScene;
};

const PREVIEW_WIDTH = 600;

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't encode the image"))), type, quality));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't draw the tee"));
    img.src = src;
  });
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

/** Where each sleeve's print lands on the flat TeeShape drawing for the preview: centre, width, tilt. */
const SLEEVES_ON_TEE: Record<"leftSleeve" | "rightSleeve", { x: number; y: number; size: number; angle: number }> = {
  // The wearer's left sleeve is on the right of the drawing (the tee faces you).
  leftSleeve: { x: 338, y: 92, size: 44, angle: 26 },
  rightSleeve: { x: 62, y: 92, size: 44, angle: -26 },
};

/**
 * The tee in its colour with the front print (or the back, when only the back prints) and any
 * sleeve prints on the sleeves, as a small JPEG.
 */
async function drawPreview(prints: Partial<Record<StudioSide, HTMLCanvasElement>>, teeColor: string): Promise<Blob> {
  const scale = PREVIEW_WIDTH / TEE_VIEWBOX.width;
  const c = document.createElement("canvas");
  c.width = PREVIEW_WIDTH;
  c.height = Math.round(TEE_VIEWBOX.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = resolveColor("var(--color-mist)");
  ctx.fillRect(0, 0, c.width, c.height);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TEE_VIEWBOX.width} ${TEE_VIEWBOX.height}">` +
    `<path d="${TEE_PATH}" fill="${resolveColor(teeColor)}" stroke="#000" stroke-width="6" stroke-linejoin="round"/>` +
    `<path d="${TEE_COLLAR}" fill="none" stroke="#000" stroke-width="5"/></svg>`;
  ctx.drawImage(await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), 0, 0, c.width, c.height);
  const body = prints.front ?? prints.back;
  if (body) {
    const a = PRINT_AREA_ON_TEE;
    ctx.drawImage(body, a.x * scale, a.y * scale, a.width * scale, a.height * scale);
  }
  for (const side of ["leftSleeve", "rightSleeve"] as const) {
    const print = prints[side];
    if (!print) continue;
    const s = SLEEVES_ON_TEE[side];
    ctx.save();
    ctx.translate(s.x * scale, s.y * scale);
    ctx.rotate((s.angle * Math.PI) / 180);
    ctx.drawImage(print, (-s.size / 2) * scale, (-s.size / 2) * scale, s.size * scale, s.size * scale);
    ctx.restore();
  }
  return toBlob(c, "image/jpeg", 0.85);
}

/**
 * Everything a saved design needs, made in the browser from the editor's scenes: a transparent
 * 300 DPI PNG per printed area (front / back 2953 × 3543 for 25 × 30 cm, sleeves 945 × 945 for
 * 8 × 8 cm), the layer pictures, a preview and the scene with picture references. Areas are drawn
 * one at a time to keep memory down on phones.
 */
export async function exportDesign(scenes: Record<StudioSide, string>, teeColor: string): Promise<ExportedDesign> {
  const parsed = Object.fromEntries(STUDIO_SIDES.map((s) => [s, JSON.parse(scenes[s]) as SideScene])) as Record<StudioSide, SideScene>;
  const printSides = printSidesOf({ sides: parsed });
  const prints: ExportedDesign["prints"] = {};
  const assets: ExportedDesign["assets"] = [];
  const assetIndex = new Map<HTMLImageElement | HTMLCanvasElement, number>();
  const scene: DesignScene = { sides: {} };
  // Small copies of each print for the preview (the full prints are dropped as soon as they're encoded).
  const thumbs: Partial<Record<StudioSide, HTMLCanvasElement>> = {};

  for (const side of STUDIO_SIDES) {
    if (parsed[side].objects.length === 0) continue;
    const px = printPx(side);
    const canvas = new StaticCanvas(undefined, { width: px.width, height: px.height, enableRetinaScaling: false, renderOnAddRemove: false });
    try {
      await canvas.loadFromJSON(scenes[side]);
      canvas.setZoom(PRINT_MULTIPLIER);
      canvas.renderAll();

      // Same order as the saved JSON: swap each inline picture for an asset reference.
      const objects: SceneObject[] = parsed[side].objects.map((o) => ({ ...o }));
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
      scene.sides[side] = { version: parsed[side].version, objects };

      if (printSides.includes(side)) {
        const el = canvas.getElement();
        const png = await toBlob(el, "image/png");
        prints[side] = new Blob([setPngDpi(new Uint8Array(await png.arrayBuffer()), PRINT_DPI) as Uint8Array<ArrayBuffer>], { type: "image/png" });
        const thumb = document.createElement("canvas");
        thumb.width = Math.round(px.width / 4);
        thumb.height = Math.round(px.height / 4);
        thumb.getContext("2d")!.drawImage(el, 0, 0, thumb.width, thumb.height);
        thumbs[side] = thumb;
      }
    } finally {
      void canvas.dispose();
    }
  }

  if (printSides.length === 0) throw new Error("Nothing to print");
  const preview = await drawPreview(thumbs, teeColor);
  return { prints, assets, preview, scene };
}

