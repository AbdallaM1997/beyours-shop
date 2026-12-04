import { FabricImage, StaticCanvas } from "fabric";
import { TEE_COLLAR, TEE_PATH } from "@/components/ui/TeeShape";
import { printSidesOf, type AssetType, type DesignScene, type SceneObject, type SideScene } from "@/lib/design";
import { setPngDpi } from "@/lib/png";
import { DESIGN_UNITS, PRINT_AREA_ON_TEE, PRINT_DPI, PRINT_MULTIPLIER, PRINT_PX, STUDIO_SIDES, TEE_VIEWBOX, type StudioSide } from "@/lib/studio";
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

/** The tee in its colour with one side's print in the print area, as a small JPEG. */
async function drawPreview(print: HTMLCanvasElement, teeColor: string): Promise<Blob> {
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
  const a = PRINT_AREA_ON_TEE;
  ctx.drawImage(print, a.x * scale, a.y * scale, a.width * scale, a.height * scale);
  return toBlob(c, "image/jpeg", 0.85);
}

/**
 * Everything a saved design needs, made in the browser from the editor's two scenes: a transparent
 * 300 DPI PNG per printed side (2953 × 3543, the 25 × 30 cm area), the layer pictures, a preview and
 * the scene with picture references. Sides are drawn one at a time to keep memory down on phones.
 */
export async function exportDesign(scenes: Record<StudioSide, string>, teeColor: string): Promise<ExportedDesign> {
  const parsed = Object.fromEntries(STUDIO_SIDES.map((s) => [s, JSON.parse(scenes[s]) as SideScene])) as Record<StudioSide, SideScene>;
  const printSides = printSidesOf({ sides: parsed });
  const prints: ExportedDesign["prints"] = {};
  const assets: ExportedDesign["assets"] = [];
  const assetIndex = new Map<HTMLImageElement | HTMLCanvasElement, number>();
  const scene: DesignScene = { sides: {} };
  let preview: Blob | null = null;

  for (const side of STUDIO_SIDES) {
    if (parsed[side].objects.length === 0) continue;
    const canvas = new StaticCanvas(undefined, { width: PRINT_PX.width, height: PRINT_PX.height, enableRetinaScaling: false, renderOnAddRemove: false });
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
          const type: AssetType = (obj as { layerKind?: string }).layerKind === "photo" ? "jpeg" : "png";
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
        preview ??= await drawPreview(el, teeColor);
      }
    } finally {
      void canvas.dispose();
    }
  }

  if (!preview) throw new Error("Nothing to print");
  return { prints, assets, preview, scene };
}

/**
 * Each side's print as a transparent canvas `width` px wide (the 5:6 print area), for the 3D
 * preview. Sides with nothing visible are left out.
 */
export async function renderSides(scenes: Record<StudioSide, string>, width: number): Promise<Partial<Record<StudioSide, HTMLCanvasElement>>> {
  const height = Math.round((width * DESIGN_UNITS.height) / DESIGN_UNITS.width);
  const out: Partial<Record<StudioSide, HTMLCanvasElement>> = {};
  for (const side of STUDIO_SIDES) {
    const parsed = JSON.parse(scenes[side]) as SideScene;
    if (!parsed.objects.some((o) => o.visible !== false)) continue;
    const canvas = new StaticCanvas(undefined, { width, height, enableRetinaScaling: false, renderOnAddRemove: false });
    try {
      await canvas.loadFromJSON(scenes[side]);
      canvas.setZoom(width / DESIGN_UNITS.width);
      canvas.renderAll();
      // A plain copy: Fabric clears its own canvas when disposed.
      const copy = document.createElement("canvas");
      copy.width = width;
      copy.height = height;
      copy.getContext("2d")!.drawImage(canvas.getElement(), 0, 0);
      out[side] = copy;
    } finally {
      void canvas.dispose();
    }
  }
  return out;
}
