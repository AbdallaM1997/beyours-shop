import { Canvas, FabricImage, FabricObject, IText } from "fabric";
import { removeLightBackground } from "@/lib/remove-background";
import type { DesignScene } from "@/lib/design";
import { DESIGN_UNITS, MIN_PRINT_DPI, placeImage, printDpi, STUDIO_SIDES, type LayerKind, type StudioSide } from "@/lib/studio";

// Our own fields on every object, kept when the scene is saved and restored (undo, sides).
FabricObject.customProperties = ["layerId", "layerKind", "layerName"];

type Tagged = FabricObject & { layerId?: string; layerKind?: LayerKind; layerName?: string };

export type Layer = { id: string; kind: LayerKind; name: string; text?: string; visible: boolean; lowRes: boolean };
export type EditorState = {
  side: StudioSide;
  layers: Layer[];
  selectedId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  /** No layers on either side. */
  empty: boolean;
  /** Sides with at least one visible layer (0–2): what gets printed and priced. */
  printSides: number;
  /** Goes up on every change to the design, so the Studio knows when it needs saving again. */
  revision: number;
}

const HISTORY_LIMIT = 30;

type SideState = { current: string; past: string[]; future: string[] };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't load the image"));
    img.src = src;
  });
}

/** Draw an image to a canvas, optionally capped in size and with its light background removed. */
function toCanvas(img: HTMLImageElement, opts: { maxSide?: number; removeBackground?: boolean }) {
  const scale = Math.min(1, (opts.maxSide ?? Infinity) / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  if (opts.removeBackground) {
    const data = ctx.getImageData(0, 0, c.width, c.height);
    removeLightBackground(data.data, c.width, c.height);
    ctx.putImageData(data, 0, 0);
  }
  return c;
}

/**
 * The 2D shirt editor. Works in design units (500 × 600 = the 25 × 30 cm print area); the view
 * is scaled to the screen. Front and back are separate scenes with their own undo history.
 */
export class StudioEditor {
  readonly canvas: Canvas;
  private side: StudioSide = "front";
  private sides: Record<StudioSide, SideState>;
  private restoring = false;
  private counter = 0;
  private revision = 0;
  private disposed = false;

  constructor(
    el: HTMLCanvasElement,
    private readonly onChange: (s: EditorState) => void,
  ) {
    this.canvas = new Canvas(el, { preserveObjectStacking: true, selection: false, uniformScaling: true });
    const empty = this.snapshot();
    this.sides = { front: { current: empty, past: [], future: [] }, back: { current: empty, past: [], future: [] } };

    const commit = () => !this.restoring && this.commit();
    this.canvas.on("object:modified", commit);
    this.canvas.on("text:editing:exited", commit);
    const emit = () => this.emit();
    this.canvas.on("selection:created", emit);
    this.canvas.on("selection:updated", emit);
    this.canvas.on("selection:cleared", emit);
    this.canvas.on("text:changed", emit);
  }

  dispose() {
    this.disposed = true;
    void this.canvas.dispose();
  }

  /** Fit the editor to `width` CSS pixels (height follows the 5:6 print area). */
  resize(width: number) {
    const zoom = width / DESIGN_UNITS.width;
    this.canvas.setDimensions({ width, height: DESIGN_UNITS.height * zoom });
    this.canvas.setZoom(zoom);
    this.canvas.requestRenderAll();
  }

  private snapshot() {
    return JSON.stringify(this.canvas.toObject());
  }

  private objects() {
    return this.canvas.getObjects() as Tagged[];
  }

  private find(id: string) {
    return this.objects().find((o) => o.layerId === id);
  }

  private commit() {
    const s = this.sides[this.side];
    const next = this.snapshot();
    if (next === s.current) return this.emit();
    s.past.push(s.current);
    if (s.past.length > HISTORY_LIMIT) s.past.shift();
    s.current = next;
    s.future = [];
    this.revision++;
    this.emit();
  }

  private emit() {
    const s = this.sides[this.side];
    const active = this.canvas.getActiveObject() as Tagged | undefined;
    const layers = this.objects()
      .map((o): Layer => ({
        id: o.layerId!,
        kind: o.layerKind ?? "photo",
        name: o.layerName ?? "",
        text: o instanceof IText ? o.text : undefined,
        visible: o.visible !== false,
        lowRes: o instanceof FabricImage ? printDpi(o.scaleX ?? 1) < MIN_PRINT_DPI : false,
      }))
      .reverse(); // top layer first, like the Figma layers list
    const other = this.sides[this.side === "front" ? "back" : "front"].current;
    this.onChange({
      side: this.side,
      layers,
      selectedId: active?.layerId ?? null,
      canUndo: s.past.length > 0,
      canRedo: s.future.length > 0,
      // A cheap test on the other side's saved scene (it can hold megabytes of inline pictures).
      empty: layers.length === 0 && other.includes('"objects":[]'),
      printSides: (layers.some((l) => l.visible) ? 1 : 0) + (other.includes('"visible":true') ? 1 : 0),
      revision: this.revision,
    });
  }

  private async restore(json: string) {
    // A scene can still be loading when the editor closes (React runs effects twice in development).
    if (this.disposed) return;
    this.restoring = true;
    try {
      await this.canvas.loadFromJSON(json);
    } catch (err) {
      this.restoring = false;
      if (this.disposed) return;
      throw err;
    }
    if (this.disposed) return;
    this.canvas.discardActiveObject();
    // Keep the canvas's own wording of the scene: a saved scene reads differently from a fresh
    // snapshot (property order, defaults), and the next commit would count that as a change.
    this.sides[this.side].current = this.snapshot();
    this.restoring = false;
    this.canvas.requestRenderAll();
    this.emit();
  }

  private add(obj: Tagged, kind: LayerKind, name: string) {
    obj.layerId = `${kind}-${Date.now().toString(36)}-${++this.counter}`;
    obj.layerKind = kind;
    obj.layerName = name;
    obj.set({ cornerColor: "#FFFFFF", cornerStrokeColor: "#000000", borderColor: "#98F800", transparentCorners: false, cornerSize: 14 });
    this.canvas.add(obj);
    this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    this.commit();
    return obj.layerId;
  }

  async addImage(src: string, kind: LayerKind, name: string, opts: { removeBackground?: boolean; fraction?: number } = {}) {
    const img = await loadImage(src);
    // Photos are capped at 2400 px: plenty for 300 DPI on most of the print area.
    const source = toCanvas(img, { maxSide: 2400, removeBackground: opts.removeBackground });
    const place = placeImage(source.width, source.height, opts.fraction ?? 0.7);
    const obj = new FabricImage(source, { left: place.left, top: place.top, originX: "left", originY: "top", scaleX: place.scale, scaleY: place.scale });
    return this.add(obj, kind, name);
  }

  async addText(text: string, color: string, name: string) {
    const arabic = /[؀-ۿ]/.test(text);
    const fontFamily = arabic ? "Baloo Bhaijaan 2" : "Fredoka";
    await document.fonts.load(`700 64px "${fontFamily}"`).catch(() => undefined);
    const obj = new IText(text, {
      left: DESIGN_UNITS.width / 2,
      top: DESIGN_UNITS.height * 0.78,
      originX: "center",
      originY: "center",
      fontFamily,
      fontWeight: 700,
      fontSize: 72,
      fill: color,
      stroke: "#000000",
      strokeWidth: 4,
      paintFirst: "stroke",
      textAlign: "center",
    });
    return this.add(obj, "text", name);
  }

  /** Swap the picture of an image layer (after "Change it"), keeping its place and size. */
  async replaceImage(id: string, src: string) {
    const old = this.find(id);
    if (!(old instanceof FabricImage)) return;
    const img = await loadImage(src);
    const source = toCanvas(img, { maxSide: 2400, removeBackground: true });
    const width = old.getScaledWidth();
    old.setElement(source);
    old.scaleToWidth(width);
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** The image of a layer on white, as sent to the model for "Change it". */
  imageOnWhite(id: string): { mimeType: string; data: string } | null {
    const obj = this.find(id);
    if (!(obj instanceof FabricImage)) return null;
    const el = obj.getElement() as HTMLCanvasElement | HTMLImageElement;
    const c = document.createElement("canvas");
    c.width = el.width;
    c.height = el.height;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(el, 0, 0);
    return { mimeType: "image/png", data: c.toDataURL("image/png").split(",")[1] };
  }

  select(id: string) {
    const obj = this.find(id);
    if (!obj) return;
    this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    this.emit();
  }

  toggleVisible(id: string) {
    const obj = this.find(id);
    if (!obj) return;
    obj.visible = obj.visible === false;
    if (!obj.visible && this.canvas.getActiveObject() === obj) this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.commit();
  }

  remove(id: string) {
    const obj = this.find(id);
    if (!obj) return;
    this.canvas.remove(obj);
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Move a layer up (towards the front) or down in the stack. */
  move(id: string, dir: "up" | "down") {
    const obj = this.find(id);
    if (!obj) return;
    if (dir === "up") this.canvas.bringObjectForward(obj);
    else this.canvas.sendObjectBackwards(obj);
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Change the selected text; history is saved when typing is done (on blur). */
  setText(text: string, done: boolean) {
    const obj = this.canvas.getActiveObject();
    if (!(obj instanceof IText)) return;
    obj.set("text", text.trim() ? text : " ");
    this.canvas.requestRenderAll();
    if (done) this.commit();
    else this.emit();
  }

  setTextColor(color: string) {
    const obj = this.canvas.getActiveObject();
    if (!(obj instanceof IText)) return;
    obj.set("fill", color);
    this.canvas.requestRenderAll();
    this.commit();
  }

  async undo() {
    const s = this.sides[this.side];
    const prev = s.past.pop();
    if (prev === undefined) return;
    s.future.push(s.current);
    s.current = prev;
    this.revision++;
    await this.restore(prev);
  }

  async redo() {
    const s = this.sides[this.side];
    const next = s.future.pop();
    if (next === undefined) return;
    s.past.push(s.current);
    s.current = next;
    this.revision++;
    await this.restore(next);
  }

  async setSide(side: StudioSide) {
    if (side === this.side) return;
    this.canvas.discardActiveObject();
    this.side = side;
    await this.restore(this.sides[side].current);
  }

  /** The current revision (see EditorState.revision), read right after saving. */
  revisionNow() {
    return this.revision;
  }

  /** Both sides as saved scenes (pictures still inline), after saving any text being typed. */
  scene(): Record<StudioSide, string> {
    this.commit();
    return { front: this.sides.front.current, back: this.sides.back.current };
  }

  /** Open a saved design: both sides replaced, history cleared, front shown. */
  async loadScene(scene: DesignScene) {
    for (const s of STUDIO_SIDES) {
      const side = scene.sides[s];
      this.sides[s] = { current: JSON.stringify({ version: side?.version, objects: side?.objects ?? [] }), past: [], future: [] };
    }
    this.side = "front";
    this.revision++;
    await this.restore(this.sides.front.current);
  }

  /** Remove the selected layer (Delete / Backspace), unless a text is being typed in. */
  removeSelected() {
    const obj = this.canvas.getActiveObject() as Tagged | undefined;
    if (!obj?.layerId || (obj instanceof IText && obj.isEditing)) return false;
    this.remove((obj as Tagged).layerId!);
    return true;
  }
}
