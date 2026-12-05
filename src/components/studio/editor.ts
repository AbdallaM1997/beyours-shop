import { Canvas, FabricImage, FabricObject, IText, Point, util } from "fabric";
import { removeLightBackground } from "@/lib/remove-background";
import type { DesignScene } from "@/lib/design";
import { designUnits, isSleeve, MIN_PRINT_DPI, placeImage, printDpi, STUDIO_SIDES, type LayerKind, type StudioSide } from "@/lib/studio";

// Our own fields on every object, kept when the scene is saved and restored (undo, sides).
FabricObject.customProperties = ["layerId", "layerKind", "layerName", "cutOut"];

type Tagged = FabricObject & { layerId?: string; layerKind?: LayerKind; layerName?: string; cutOut?: boolean };

export type Layer = {
  id: string;
  kind: LayerKind;
  name: string;
  text?: string;
  visible: boolean;
  lowRes: boolean;
  /** A photo whose background was removed. */
  cutOut?: boolean;
};
export type EditorState = {
  /** The print area being edited: new layers go here, undo works here. */
  side: StudioSide;
  layers: Layer[];
  selectedId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  /** No layers on any area. */
  empty: boolean;
  /** Areas with at least one visible layer: what gets printed and priced. */
  printed: StudioSide[];
  /** Layers on each area (visible or not), for the area tabs. */
  counts: Record<StudioSide, number>;
  /** Goes up on every change to the design, so the Studio knows when it needs saving again. */
  revision: number;
};

const HISTORY_LIMIT = 30;
const CONTROL_STYLE = { cornerColor: "#FFFFFF", cornerStrokeColor: "#000000", borderColor: "#98F800", transparentCorners: false, cornerSize: 14 } as const;

type SideState = { canvas: Canvas; current: string; past: string[]; future: string[] };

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

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The shirt editor. Each print area (front, back, both sleeves) is its own live Fabric canvas
 * working in design units (20 per cm: the front is 500 × 600, a sleeve 160 × 160), scaled to the
 * screen, with its own undo history. Keeping every area live lets the 3D view draw and edit any
 * of them without reloading scenes.
 */
export class StudioEditor {
  private side: StudioSide = "front";
  private sides: Record<StudioSide, SideState>;
  private restoring = false;
  private drawing = false;
  private counter = 0;
  private revision = 0;
  private disposed = false;
  private renderListeners = new Set<(side: StudioSide) => void>();

  constructor(
    els: Record<StudioSide, HTMLCanvasElement>,
    private readonly onChange: (s: EditorState) => void,
  ) {
    this.sides = {} as Record<StudioSide, SideState>;
    for (const side of STUDIO_SIDES) {
      const canvas = new Canvas(els[side], { preserveObjectStacking: true, selection: false, uniformScaling: true });
      const u = designUnits(side);
      canvas.setDimensions(u);
      const empty = JSON.stringify(canvas.toObject());
      this.sides[side] = { canvas, current: empty, past: [], future: [] };

      const commit = () => !this.restoring && this.commit(side);
      canvas.on("object:modified", commit);
      canvas.on("text:editing:exited", commit);
      const emit = () => side === this.side && this.emit();
      canvas.on("selection:created", emit);
      canvas.on("selection:updated", emit);
      canvas.on("selection:cleared", emit);
      canvas.on("text:changed", emit);
      // The 3D view redraws an area's print whenever its canvas paints (not for our own copies).
      canvas.on("after:render", () => !this.drawing && this.renderListeners.forEach((l) => l(side)));
    }
  }

  dispose() {
    this.disposed = true;
    for (const s of STUDIO_SIDES) void this.sides[s].canvas.dispose();
  }

  private get canvas() {
    return this.sides[this.side].canvas;
  }

  /** Fit an area's editor to `width` CSS pixels (height follows its print area). */
  resize(side: StudioSide, width: number) {
    const u = designUnits(side);
    const zoom = width / u.width;
    const c = this.sides[side].canvas;
    c.setDimensions({ width, height: u.height * zoom });
    c.setZoom(zoom);
    c.requestRenderAll();
  }

  private snapshot(side: StudioSide) {
    return JSON.stringify(this.sides[side].canvas.toObject());
  }

  private objects(side = this.side) {
    return this.sides[side].canvas.getObjects() as Tagged[];
  }

  /** A layer and the area it is on. */
  private locate(id: string): { obj: Tagged; side: StudioSide } | null {
    for (const side of STUDIO_SIDES) {
      const obj = this.objects(side).find((o) => o.layerId === id);
      if (obj) return { obj, side };
    }
    return null;
  }

  private find(id: string) {
    return this.locate(id)?.obj;
  }

  private commit(side: StudioSide = this.side) {
    const s = this.sides[side];
    const next = this.snapshot(side);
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
        cutOut: o.cutOut === true,
      }))
      .reverse(); // top layer first, like the Figma layers list
    const counts = Object.fromEntries(STUDIO_SIDES.map((side) => [side, this.objects(side).length])) as Record<StudioSide, number>;
    this.onChange({
      side: this.side,
      layers,
      selectedId: active?.layerId ?? null,
      canUndo: s.past.length > 0,
      canRedo: s.future.length > 0,
      empty: STUDIO_SIDES.every((side) => counts[side] === 0),
      printed: STUDIO_SIDES.filter((side) => this.objects(side).some((o) => o.visible !== false)),
      counts,
      revision: this.revision,
    });
  }

  private async restore(side: StudioSide, json: string) {
    // A scene can still be loading when the editor closes (React runs effects twice in development).
    if (this.disposed) return;
    const canvas = this.sides[side].canvas;
    this.restoring = true;
    try {
      await canvas.loadFromJSON(json);
    } catch (err) {
      this.restoring = false;
      if (this.disposed) return;
      throw err;
    }
    if (this.disposed) return;
    canvas.discardActiveObject();
    for (const o of canvas.getObjects()) o.set(CONTROL_STYLE);
    // Keep the canvas's own wording of the scene: a saved scene reads differently from a fresh
    // snapshot (property order, defaults), and the next commit would count that as a change.
    this.sides[side].current = this.snapshot(side);
    this.restoring = false;
    canvas.requestRenderAll();
    this.emit();
  }

  /** A playful entrance for a new layer: it pops in from small with a little overshoot. */
  private popIn(obj: Tagged) {
    if (reducedMotion()) return;
    const sx = obj.scaleX ?? 1;
    const sy = obj.scaleY ?? 1;
    const angle = obj.angle ?? 0;
    obj.set({ scaleX: sx * 0.3, scaleY: sy * 0.3, angle: angle - 12 });
    const canvas = this.canvas;
    obj.animate({ scaleX: sx, scaleY: sy, angle }, { duration: 520, easing: util.ease.easeOutBack, onChange: () => canvas.requestRenderAll(), onComplete: () => obj.setCoords() });
  }

  private add(obj: Tagged, kind: LayerKind, name: string) {
    obj.layerId = `${kind}-${Date.now().toString(36)}-${++this.counter}`;
    obj.layerKind = kind;
    obj.layerName = name;
    obj.set(CONTROL_STYLE);
    this.canvas.add(obj);
    this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    // History keeps the final size; the pop-in only plays on screen.
    this.commit();
    this.popIn(obj);
    return obj.layerId;
  }

  async addImage(src: string, kind: LayerKind, name: string, opts: { removeBackground?: boolean; fraction?: number } = {}) {
    const img = await loadImage(src);
    // Photos are capped at 2400 px: plenty for 300 DPI on most of the print area.
    const source = toCanvas(img, { maxSide: 2400, removeBackground: opts.removeBackground });
    // Sleeves are small: a picture fills more of them.
    const fraction = isSleeve(this.side) ? Math.max(0.8, opts.fraction ?? 0.7) : (opts.fraction ?? 0.7);
    const place = placeImage(source.width, source.height, fraction, this.side);
    const obj = new FabricImage(source, { left: place.left, top: place.top, originX: "left", originY: "top", scaleX: place.scale, scaleY: place.scale });
    return this.add(obj, kind, name);
  }

  async addText(text: string, color: string, name: string) {
    const arabic = /[؀-ۿ]/.test(text);
    const fontFamily = arabic ? "Baloo Bhaijaan 2" : "Fredoka";
    await document.fonts.load(`700 64px "${fontFamily}"`).catch(() => undefined);
    const u = designUnits(this.side);
    const sleeve = isSleeve(this.side);
    const obj = new IText(text, {
      left: u.width / 2,
      top: sleeve ? u.height / 2 : u.height * 0.78,
      originX: "center",
      originY: "center",
      fontFamily,
      fontWeight: 700,
      fontSize: sleeve ? 34 : 72,
      fill: color,
      stroke: "#000000",
      strokeWidth: sleeve ? 2 : 4,
      paintFirst: "stroke",
      textAlign: "center",
    });
    // Long words on a sleeve: shrink to fit its width.
    if (obj.width > u.width * 0.9) obj.scaleToWidth(u.width * 0.9);
    return this.add(obj, "text", name);
  }

  /** Swap the picture of an image layer (after "Change it"), keeping its place and size. */
  async replaceImage(id: string, src: string) {
    const found = this.locate(id);
    if (!found || !(found.obj instanceof FabricImage)) return;
    const old = found.obj;
    const img = await loadImage(src);
    const source = toCanvas(img, { maxSide: 2400, removeBackground: true });
    const width = old.getScaledWidth();
    old.setElement(source);
    old.scaleToWidth(width);
    this.sides[found.side].canvas.requestRenderAll();
    this.commit(found.side);
  }

  /** A picture layer's own picture (full size), e.g. to remove its background. */
  imageOf(id: string): HTMLCanvasElement | HTMLImageElement | null {
    const obj = this.find(id);
    return obj instanceof FabricImage ? (obj.getElement() as HTMLCanvasElement | HTMLImageElement) : null;
  }

  /** Put a same-size picture in place of a layer's (its background removed), as one undo step. */
  setCutOut(id: string, picture: HTMLCanvasElement) {
    const found = this.locate(id);
    if (!found || !(found.obj instanceof FabricImage)) return;
    const obj = found.obj as FabricImage & Tagged;
    const width = obj.getScaledWidth();
    obj.setElement(picture);
    obj.scaleToWidth(width);
    obj.cutOut = true;
    this.sides[found.side].canvas.requestRenderAll();
    this.commit(found.side);
    this.popIn(obj);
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
    const found = this.locate(id);
    if (!found) return;
    if (found.side !== this.side) this.switchTo(found.side);
    this.canvas.setActiveObject(found.obj);
    this.canvas.requestRenderAll();
    this.emit();
  }

  deselect() {
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.emit();
  }

  toggleVisible(id: string) {
    const found = this.locate(id);
    if (!found) return;
    const { obj, side } = found;
    const canvas = this.sides[side].canvas;
    obj.visible = obj.visible === false;
    if (!obj.visible && canvas.getActiveObject() === obj) canvas.discardActiveObject();
    canvas.requestRenderAll();
    this.commit(side);
  }

  remove(id: string) {
    const found = this.locate(id);
    if (!found) return;
    const canvas = this.sides[found.side].canvas;
    canvas.remove(found.obj);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    this.commit(found.side);
  }

  /** Move a layer up (towards the front) or down in the stack. */
  move(id: string, dir: "up" | "down") {
    const found = this.locate(id);
    if (!found) return;
    const canvas = this.sides[found.side].canvas;
    if (dir === "up") canvas.bringObjectForward(found.obj);
    else canvas.sendObjectBackwards(found.obj);
    canvas.requestRenderAll();
    this.commit(found.side);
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
    await this.restore(this.side, prev);
  }

  async redo() {
    const s = this.sides[this.side];
    const next = s.future.pop();
    if (next === undefined) return;
    s.past.push(s.current);
    s.current = next;
    this.revision++;
    await this.restore(this.side, next);
  }

  private switchTo(side: StudioSide) {
    // Save any text being typed on the area we leave.
    this.commit(this.side);
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.side = side;
  }

  /** Edit another print area. Every area stays live, so nothing is reloaded. */
  setSide(side: StudioSide) {
    if (side === this.side) return;
    this.switchTo(side);
    this.emit();
  }

  /** The current revision (see EditorState.revision), read right after saving. */
  revisionNow() {
    return this.revision;
  }

  /** Every area as a saved scene (pictures still inline), after saving any text being typed. */
  scene(): Record<StudioSide, string> {
    this.commit();
    return Object.fromEntries(STUDIO_SIDES.map((s) => [s, this.sides[s].current])) as Record<StudioSide, string>;
  }

  /** Open a saved design: every area replaced, history cleared, front shown. */
  async loadScene(scene: DesignScene) {
    this.canvas.discardActiveObject();
    this.side = "front";
    this.revision++;
    for (const s of STUDIO_SIDES) {
      const side = scene.sides[s];
      const json = JSON.stringify({ version: side?.version, objects: side?.objects ?? [] });
      this.sides[s].past = [];
      this.sides[s].future = [];
      this.sides[s].current = json;
      await this.restore(s, json);
    }
  }

  /** Remove the selected layer (Delete / Backspace), unless a text is being typed in. */
  removeSelected() {
    const obj = this.canvas.getActiveObject() as Tagged | undefined;
    const id = obj?.layerId;
    if (!id || (obj instanceof IText && obj.isEditing)) return false;
    this.remove(id);
    return true;
  }

  // ——— For the 3D view ———

  /** Called with the area whenever that area's canvas repaints. Returns an unsubscribe function. */
  onRender(listener: (side: StudioSide) => void) {
    this.renderListeners.add(listener);
    return () => void this.renderListeners.delete(listener);
  }

  /**
   * An area's print as a transparent canvas `width` px wide, for the 3D tee. The selected layer
   * gets a dashed outline so it can be seen and moved on the tee.
   */
  drawArea(side: StudioSide, width: number, outline = true): HTMLCanvasElement | null {
    const canvas = this.sides[side].canvas;
    const visible = canvas.getObjects().filter((o) => o.visible !== false);
    const active = canvas.getActiveObject();
    if (visible.length === 0) return null;
    this.drawing = true;
    let out: HTMLCanvasElement;
    try {
      out = canvas.toCanvasElement(width / canvas.getWidth());
    } finally {
      this.drawing = false;
    }
    if (outline && active && side === this.side && active.visible !== false) {
      const k = width / designUnits(side).width;
      const ctx = out.getContext("2d")!;
      const pts = active.getCoords();
      ctx.save();
      ctx.lineWidth = Math.max(3, width / 160);
      ctx.setLineDash([ctx.lineWidth * 3, ctx.lineWidth * 2]);
      for (const [color, offset] of [["#000000", 0], ["#98F800", ctx.lineWidth * 2.5]] as const) {
        ctx.strokeStyle = color;
        ctx.lineDashOffset = offset;
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
    return out;
  }

  /** The top visible layer under a point of an area (design units), if any. */
  layerAt(side: StudioSide, x: number, y: number): string | null {
    const p = new Point(x, y);
    const hit = [...this.objects(side)].reverse().find((o) => o.visible !== false && o.containsPoint(p));
    return hit?.layerId ?? null;
  }

  /** Select a layer from the 3D view: its area becomes the one being edited. */
  pick(side: StudioSide, id: string | null) {
    if (side !== this.side) this.switchTo(side);
    const obj = id ? this.find(id) : undefined;
    if (obj) this.canvas.setActiveObject(obj);
    else this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.emit();
  }

  /** The selected layer's position (its origin point, design units), for dragging it in 3D. */
  selectedPosition(): { x: number; y: number } | null {
    const obj = this.canvas.getActiveObject();
    return obj ? { x: obj.left ?? 0, y: obj.top ?? 0 } : null;
  }

  /** Drag the selected layer in 3D: `done` saves it to history. */
  moveSelectedTo(x: number, y: number, done: boolean) {
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    obj.set({ left: x, top: y });
    obj.setCoords();
    this.canvas.requestRenderAll();
    if (done) this.commit();
  }

  /** Grow or shrink the selected layer about its centre (buttons in the 3D view). */
  scaleSelected(factor: number) {
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    const centre = obj.getCenterPoint();
    const u = designUnits(this.side);
    // Never bigger than twice the area, never smaller than a few millimetres.
    const next = Math.min(Math.max((obj.scaleX ?? 1) * factor, 6 / obj.width), (u.width * 2) / obj.width);
    obj.set({ scaleX: next, scaleY: next * ((obj.scaleY ?? 1) / (obj.scaleX ?? 1)) });
    obj.setPositionByOrigin(centre, "center", "center");
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Turn the selected layer about its centre. */
  rotateSelected(degrees: number) {
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    obj.rotate((obj.angle ?? 0) + degrees);
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }
}
