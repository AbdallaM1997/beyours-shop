import { cache, Canvas, FabricImage, FabricObject, Group, IText, Point, Polygon, runningAnimations, util } from "fabric";
import { removeLightBackground } from "@/lib/remove-background";
import { garmentOf, toTeeScene, type DesignScene } from "@/lib/design";
import { MIN_PRINT_DPI, type LayerKind } from "@/lib/studio";
import { defaultFont, fontOf, fontStack, type StudioFont } from "@/lib/studio-fonts";
import { composeSide, type DrawSide } from "./compose";
import { loadStudioFont } from "./fonts";
import type { Garment } from "@/lib/garments";
import { spotBox, type Spot } from "@/lib/placements";
import { chestBox, cmPerUnit, measureInk, PRINT_PARTS, REFERENCE_SIZE, STUDIO_VIEWS, teeDpi, viewLayout, type Box, type PrintPart, type StudioView } from "@/lib/tee-pattern";

// Our own fields on every object, kept when the scene is saved and restored (undo, sides).
FabricObject.customProperties = ["layerId", "layerKind", "layerName", "cutOut"];

type Tagged = FabricObject & { layerId?: string; layerKind?: LayerKind; layerName?: string; cutOut?: boolean };

export type Layer = {
  id: string;
  kind: LayerKind;
  name: string;
  text?: string;
  /** A text layer's font (Studio font id), if it is one of the Studio's. */
  font?: string;
  visible: boolean;
  lowRes: boolean;
  /** A photo whose background was removed. */
  cutOut?: boolean;
};
export type EditorState = {
  /** What is being designed (tee, hoodie). */
  garment: Garment;
  /** The side of the tee being edited (front or back): new layers go here, undo works here. */
  view: StudioView;
  layers: Layer[];
  selectedId: string | null;
  /** The selected layer's printed size on the chosen tee size, in centimetres. */
  selectedCm: { width: number; height: number } | null;
  canUndo: boolean;
  canRedo: boolean;
  /** No layers on either side. */
  empty: boolean;
  /** Print parts with ink on them (body, sleeve halves): what gets printed and priced. */
  printed: PrintPart[];
  /** Layers on each side (visible or not), for the Front / Back switch. */
  counts: Record<StudioView, number>;
  /** Goes up on every change to the design, so the Studio knows when it needs saving again. */
  revision: number;
};

const HISTORY_LIMIT = 30;
const CONTROL_STYLE = { cornerColor: "#FFFFFF", cornerStrokeColor: "#000000", borderColor: "#98F800", transparentCorners: false, cornerSize: 10, touchCornerSize: 28 } as const;

type ViewState = { canvas: Canvas; current: string; past: string[]; future: string[]; ink: Partial<Record<PrintPart, Box>> };

/**
 * Text is drawn straight onto the canvas, not through Fabric's per-object picture cache: the cache
 * is cut to the letters' measured box, which trims letters that hang past it (the tail of an "f",
 * joined Arabic letters next to English).
 */
const TEXT_CACHING = false;

/** Ink is measured on a small copy of each side: one pixel per this many design units. */
const INK_UNITS_PER_PX = 4;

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

/** The tee's outline on a side, as the canvas clip: anything off the tee is trimmed. */
function teeClip(g: Garment, view: StudioView) {
  const parts = viewLayout(g, view).parts.map((p) => new Polygon(p.outline.map((q) => ({ x: q.x, y: q.y })), { objectCaching: false }));
  return new Group(parts, { absolutePositioned: true, objectCaching: false });
}

/**
 * The shirt editor. Each side of the tee (front, back) is one live Fabric canvas over the whole
 * tee laid flat, sleeves included (see tee-pattern.ts), working in design units and scaled to the
 * screen, with its own undo history. Layers can go anywhere; whatever is off the tee is trimmed.
 * Keeping both sides live lets the 3D view draw and edit either without reloading scenes.
 */
export class StudioEditor {
  private view: StudioView = "front";
  private views: Record<StudioView, ViewState>;
  private size: string = REFERENCE_SIZE;
  private garment: Garment = "tee";
  /** Each side's width on screen (CSS px), to fit again when the garment changes. */
  private widths: Partial<Record<StudioView, number>> = {};
  private restoring = false;
  private drawing = false;
  private counter = 0;
  private revision = 0;
  private disposed = false;
  private renderListeners = new Set<(view: StudioView) => void>();

  constructor(
    els: Record<StudioView, HTMLCanvasElement>,
    private readonly onChange: (s: EditorState) => void,
    /** Canvases behind each side's editor for the art carried on from the other side. */
    private readonly ghosts?: Record<StudioView, HTMLCanvasElement>,
  ) {
    this.views = {} as Record<StudioView, ViewState>;
    for (const view of STUDIO_VIEWS) {
      const l = viewLayout(this.garment, view);
      const canvas = new Canvas(els[view], { preserveObjectStacking: true, selection: false, uniformScaling: true, controlsAboveOverlay: true });
      canvas.setDimensions({ width: l.width, height: l.height });
      canvas.clipPath = teeClip(this.garment, view);
      const empty = JSON.stringify(canvas.toObject());
      this.views[view] = { canvas, current: empty, past: [], future: [], ink: {} };

      const commit = () => !this.restoring && this.commit(view);
      canvas.on("object:modified", commit);
      canvas.on("text:editing:exited", commit);
      const emit = () => view === this.view && this.emit();
      canvas.on("selection:created", emit);
      canvas.on("selection:updated", emit);
      canvas.on("selection:cleared", emit);
      canvas.on("text:changed", emit);
      // The printed size follows the finger while a layer is being resized.
      canvas.on("object:scaling", emit);
      // Front and back can both be on screen: touching one makes it the side being edited.
      canvas.on("mouse:down:before", () => {
        if (view === this.view) return;
        this.switchTo(view);
        this.emit();
      });
      // The 3D view redraws a side whenever its canvas paints (not for our own copies).
      canvas.on("after:render", () => {
        if (this.drawing) return;
        this.renderListeners.forEach((l) => l(view));
        this.scheduleGhosts();
      });
    }
    // Arabic letters in any font come from Baloo Bhaijaan 2: have its Arabic letters ready.
    void loadStudioFont(defaultFont("ع")).then(() => this.remeasureText());
  }

  /**
   * Fabric measures each letter once per font and keeps the sizes. Letters measured before their
   * font file arrived (Arabic, usually) come out the wrong width, and the end of the text gets cut
   * off on screen and in print: forget the sizes and measure every text again.
   */
  private remeasureText() {
    if (this.disposed) return;
    cache.clearFontCache();
    for (const v of STUDIO_VIEWS) {
      for (const o of this.views[v].canvas.getObjects()) {
        if (!(o instanceof IText)) continue;
        o.initDimensions();
        o.setCoords();
        o.dirty = true;
      }
      this.views[v].canvas.requestRenderAll();
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.ghostFrame);
    for (const v of STUDIO_VIEWS) void this.views[v].canvas.dispose();
  }

  private get canvas() {
    return this.views[this.view].canvas;
  }

  /** Fit a side's editor to `width` CSS pixels (height follows the tee). */
  resize(view: StudioView, width: number) {
    this.widths[view] = width;
    const l = viewLayout(this.garment, view);
    const zoom = width / l.width;
    const c = this.views[view].canvas;
    c.setDimensions({ width, height: l.height * zoom });
    c.setZoom(zoom);
    c.requestRenderAll();
  }

  /**
   * Design on another garment: each side's canvas takes that garment's flat shape and outline, and
   * the layers move with the chest so they keep their place (a design across the chest stays across
   * the chest).
   */
  setGarment(g: Garment) {
    if (g === this.garment) return;
    const before = this.garment;
    this.applyGarment(g);
    this.restoring = true;
    for (const view of STUDIO_VIEWS) {
      const from = chestBox(before, view);
      const to = chestBox(g, view);
      const k = to.width / from.width;
      const c = this.views[view].canvas;
      for (const o of c.getObjects()) {
        const centre = o.getCenterPoint();
        o.set({ scaleX: (o.scaleX ?? 1) * k, scaleY: (o.scaleY ?? 1) * k });
        o.setPositionByOrigin(new Point(to.x + (centre.x - from.x) * k, to.y + (centre.y - from.y) * k), "center", "center");
        o.setCoords();
      }
      // The moved layers are the new starting point: undo stays on this garment.
      const s = this.views[view];
      s.current = this.snapshot(view);
      s.past = [];
      s.future = [];
    }
    this.restoring = false;
    this.revision++;
    this.measure();
    this.emit();
    for (const v of STUDIO_VIEWS) this.views[v].canvas.requestRenderAll();
  }

  /** Each side's canvas takes the garment's flat shape and outline. */
  private applyGarment(g: Garment) {
    this.garment = g;
    for (const view of STUDIO_VIEWS) {
      const l = viewLayout(g, view);
      const c = this.views[view].canvas;
      c.clipPath = teeClip(g, view);
      c.setDimensions({ width: l.width, height: l.height });
      const w = this.widths[view];
      if (w) this.resize(view, w);
    }
  }

  /** The garment being designed. */
  currentGarment() {
    return this.garment;
  }

  /** The tee size: prints are made for it, and pictures are checked for sharpness at it. */
  setSize(size: string) {
    if (size === this.size) return;
    this.size = size;
    this.emit();
  }

  private snapshot(view: StudioView) {
    return JSON.stringify(this.views[view].canvas.toObject());
  }

  private objects(view = this.view) {
    return this.views[view].canvas.getObjects() as Tagged[];
  }

  /** A layer and the side it is on. */
  private locate(id: string): { obj: Tagged; view: StudioView } | null {
    for (const view of STUDIO_VIEWS) {
      const obj = this.objects(view).find((o) => o.layerId === id);
      if (obj) return { obj, view };
    }
    return null;
  }

  private find(id: string) {
    return this.locate(id)?.obj;
  }

  private hasLayers(view: StudioView) {
    return this.views[view].canvas.getObjects().some((o) => o.visible !== false);
  }

  /** A side's own layers drawn `width` px wide, nothing trimmed (art past the tee may carry on round it), no selection outline. */
  private raw(view: StudioView, width: number) {
    const canvas = this.views[view].canvas;
    const clip = canvas.clipPath;
    this.drawing = true;
    canvas.clipPath = undefined;
    try {
      return canvas.toCanvasElement(width / canvas.getWidth());
    } finally {
      canvas.clipPath = clip;
      this.drawing = false;
    }
  }

  /**
   * A side's art as it prints, `width` px wide: its own layers plus whatever carries on from the
   * other side (over a sleeve, round a side seam), or null when there is none.
   */
  private art(view: StudioView, width: number, opts: { own?: boolean } = {}): HTMLCanvasElement | null {
    const other: StudioView = view === "front" ? "back" : "front";
    const own = opts.own !== false && this.hasLayers(view);
    if (!own && !this.hasLayers(other)) return null;
    const raws: Partial<Record<StudioView, HTMLCanvasElement>> = {};
    const draw: DrawSide = (v, ctx, m) => {
      if (!this.hasLayers(v)) return;
      const img = (raws[v] ??= this.raw(v, Math.ceil(viewLayout(this.garment, v).width * (width / viewLayout(this.garment, view).width))));
      const k = viewLayout(this.garment, v).width / img.width;
      ctx.setTransform(m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4], m[5]);
      ctx.drawImage(img, 0, 0);
    };
    const l = viewLayout(this.garment, view);
    const out = document.createElement("canvas");
    out.width = Math.ceil(width);
    out.height = Math.ceil((l.height * width) / l.width);
    const k = width / l.width;
    composeSide(this.garment, out.getContext("2d")!, view, [k, 0, 0, k, 0, 0], draw, { own });
    return out;
  }

  /** Where each side has ink (its own and what carries on from the other side), measured on a small copy. */
  private measure() {
    for (const view of STUDIO_VIEWS) {
      const l = viewLayout(this.garment, view);
      const out = this.art(view, Math.ceil(l.width / INK_UNITS_PER_PX));
      this.views[view].ink = out ? measureInk(this.garment, view, out.getContext("2d")!.getImageData(0, 0, out.width, out.height).data, out.width, out.height, l.width / out.width) : {};
    }
  }

  /** Show on each side, behind its own layers, the art that carries on onto it from the other side (it prints there). */
  private drawGhosts() {
    this.ghostFrame = 0;
    if (!this.ghosts || this.disposed) return;
    for (const view of STUDIO_VIEWS) {
      const el = this.ghosts[view];
      const w = Math.round(el.clientWidth * (window.devicePixelRatio || 1));
      if (!w) continue;
      const art = this.art(view, w, { own: false });
      el.width = w;
      el.height = Math.round((viewLayout(this.garment, view).height * w) / viewLayout(this.garment, view).width);
      if (art) el.getContext("2d")!.drawImage(art, 0, 0);
    }
  }

  private ghostFrame = 0;
  private scheduleGhosts() {
    if (this.ghosts && !this.ghostFrame && !this.disposed) this.ghostFrame = requestAnimationFrame(() => this.drawGhosts());
  }

  private commit(view: StudioView = this.view) {
    const s = this.views[view];
    const next = this.snapshot(view);
    if (next === s.current) return this.emit();
    s.past.push(s.current);
    if (s.past.length > HISTORY_LIMIT) s.past.shift();
    s.current = next;
    s.future = [];
    this.revision++;
    this.measure();
    this.emit();
  }

  private emit() {
    const s = this.views[this.view];
    const active = this.canvas.getActiveObject() as Tagged | undefined;
    const layers = this.objects()
      .map((o): Layer => ({
        id: o.layerId!,
        kind: o.layerKind ?? "photo",
        name: o.layerName ?? "",
        text: o instanceof IText ? o.text : undefined,
        font: o instanceof IText ? fontOf(o.fontFamily)?.id : undefined,
        visible: o.visible !== false,
        lowRes: o instanceof FabricImage ? teeDpi(this.garment, Math.max(o.scaleX ?? 1, o.scaleY ?? 1), this.size) < MIN_PRINT_DPI : false,
        cutOut: o.cutOut === true,
      }))
      .reverse(); // top layer first, like the Figma layers list
    const counts = Object.fromEntries(STUDIO_VIEWS.map((v) => [v, this.objects(v).length])) as Record<StudioView, number>;
    this.onChange({
      garment: this.garment,
      view: this.view,
      layers,
      selectedId: active?.layerId ?? null,
      selectedCm: active ? { width: active.getScaledWidth() * cmPerUnit(this.garment, this.size), height: active.getScaledHeight() * cmPerUnit(this.garment, this.size) } : null,
      canUndo: s.past.length > 0,
      canRedo: s.future.length > 0,
      empty: STUDIO_VIEWS.every((v) => counts[v] === 0),
      printed: PRINT_PARTS.filter((p) => STUDIO_VIEWS.some((v) => this.views[v].ink[p])),
      counts,
      revision: this.revision,
    });
  }

  private async restore(view: StudioView, json: string) {
    // A scene can still be loading when the editor closes (React runs effects twice in development).
    if (this.disposed) return;
    const canvas = this.views[view].canvas;
    this.restoring = true;
    try {
      await canvas.loadFromJSON(json);
    } catch (err) {
      this.restoring = false;
      if (this.disposed) return;
      throw err;
    }
    if (this.disposed) return;
    // loadFromJSON replaces the canvas's clip with the saved one (none): put the tee back.
    canvas.clipPath = teeClip(this.garment, view);
    canvas.discardActiveObject();
    for (const o of canvas.getObjects()) {
      o.set(CONTROL_STYLE);
      if (o instanceof IText) o.objectCaching = TEXT_CACHING;
    }
    // Keep the canvas's own wording of the scene: a saved scene reads differently from a fresh
    // snapshot (property order, defaults), and the next commit would count that as a change.
    this.views[view].current = this.snapshot(view);
    this.restoring = false;
    canvas.requestRenderAll();
    this.measure();
    this.emit();
  }

  /** The layer popping in right now and the size it is growing to. */
  private popping: { obj: Tagged; scaleX: number; scaleY: number; angle: number } | null = null;

  /** Finish a pop-in at once, before something else sets the layer's size or turn. */
  private settle() {
    const p = this.popping;
    if (!p) return;
    this.popping = null;
    runningAnimations.cancelByTarget(p.obj);
    p.obj.set({ scaleX: p.scaleX, scaleY: p.scaleY, angle: p.angle });
    p.obj.setCoords();
  }

  /** A playful entrance for a new layer: it pops in from small with a little overshoot. */
  private popIn(obj: Tagged) {
    if (reducedMotion()) return;
    this.settle();
    const sx = obj.scaleX ?? 1;
    const sy = obj.scaleY ?? 1;
    const angle = obj.angle ?? 0;
    obj.set({ scaleX: sx * 0.3, scaleY: sy * 0.3, angle: angle - 12 });
    const canvas = this.canvas;
    this.popping = { obj, scaleX: sx, scaleY: sy, angle };
    const done = () => {
      obj.setCoords();
      if (this.popping?.obj === obj) this.popping = null;
    };
    obj.animate({ scaleX: sx, scaleY: sy, angle }, { duration: 520, easing: util.ease.easeOutBack, onChange: () => canvas.requestRenderAll(), onComplete: done });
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
    // Photos are capped at 2400 px: plenty for 300 DPI on most of the chest.
    const source = toCanvas(img, { maxSide: 2400, removeBackground: opts.removeBackground });
    // New pictures go in the middle of the chest (or upper back); they can be moved anywhere.
    const box = chestBox(this.garment, this.view);
    const fraction = opts.fraction ?? 0.7;
    const scale = Math.min((box.width * fraction) / source.width, (box.height * fraction) / source.height);
    const obj = new FabricImage(source, {
      left: box.x + box.width / 2,
      top: box.y + box.height / 2,
      originX: "center",
      originY: "center",
      scaleX: scale,
      scaleY: scale,
    });
    return this.add(obj, kind, name);
  }

  async addText(text: string, color: string, name: string) {
    const font = defaultFont(text);
    await loadStudioFont(font);
    const box = chestBox(this.garment, this.view);
    const obj = new IText(text, {
      left: box.x + box.width / 2,
      top: box.y + box.height * 0.78,
      originX: "center",
      originY: "center",
      fontFamily: fontStack(font),
      fontWeight: font.weight,
      fontSize: 56,
      fill: color,
      stroke: "#000000",
      strokeWidth: 3,
      paintFirst: "stroke",
      textAlign: "center",
      objectCaching: TEXT_CACHING,
    });
    // Long words: shrink to fit the chest.
    if (obj.width > box.width) obj.scaleToWidth(box.width);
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
    this.views[found.view].canvas.requestRenderAll();
    this.commit(found.view);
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
    this.views[found.view].canvas.requestRenderAll();
    this.commit(found.view);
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
    if (found.view !== this.view) this.switchTo(found.view);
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
    const { obj, view } = found;
    const canvas = this.views[view].canvas;
    obj.visible = obj.visible === false;
    if (!obj.visible && canvas.getActiveObject() === obj) canvas.discardActiveObject();
    canvas.requestRenderAll();
    this.commit(view);
  }

  remove(id: string) {
    const found = this.locate(id);
    if (!found) return;
    const canvas = this.views[found.view].canvas;
    canvas.remove(found.obj);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    this.commit(found.view);
  }

  /** Move a layer up (towards the front) or down in the stack. */
  move(id: string, dir: "up" | "down") {
    const found = this.locate(id);
    if (!found) return;
    const canvas = this.views[found.view].canvas;
    if (dir === "up") canvas.bringObjectForward(found.obj);
    else canvas.sendObjectBackwards(found.obj);
    canvas.requestRenderAll();
    this.commit(found.view);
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

  /** Change the selected text's font (loaded first), as one undo step. */
  async setTextFont(font: StudioFont) {
    const obj = this.canvas.getActiveObject();
    if (!(obj instanceof IText)) return;
    await loadStudioFont(font);
    // Fabric measures letters once per font: forget any measurements taken before the font arrived.
    cache.clearFontCache();
    const centre = obj.getCenterPoint();
    obj.set({ fontFamily: fontStack(font), fontWeight: font.weight });
    obj.initDimensions();
    obj.setPositionByOrigin(centre, "center", "center");
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
    // A font that has only just arrived can measure a little short the first time: measure again once it has settled.
    void document.fonts.ready.then(() => setTimeout(() => this.remeasureText(), 60));
  }

  setTextColor(color: string) {
    const obj = this.canvas.getActiveObject();
    if (!(obj instanceof IText)) return;
    obj.set("fill", color);
    this.canvas.requestRenderAll();
    this.commit();
  }

  async undo() {
    const s = this.views[this.view];
    const prev = s.past.pop();
    if (prev === undefined) return;
    s.future.push(s.current);
    s.current = prev;
    this.revision++;
    await this.restore(this.view, prev);
  }

  async redo() {
    const s = this.views[this.view];
    const next = s.future.pop();
    if (next === undefined) return;
    s.past.push(s.current);
    s.current = next;
    this.revision++;
    await this.restore(this.view, next);
  }

  private switchTo(view: StudioView) {
    // Save any text being typed on the side we leave.
    this.commit(this.view);
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.view = view;
  }

  /** Edit the other side of the tee. Both stay live, so nothing is reloaded. */
  setView(view: StudioView) {
    if (view === this.view) return;
    this.switchTo(view);
    this.emit();
  }

  /** The current revision (see EditorState.revision), read right after saving. */
  revisionNow() {
    return this.revision;
  }

  /** Both sides as saved scenes (pictures still inline), after saving any text being typed. */
  scene(): Record<StudioView, string> {
    this.commit();
    return { front: this.views.front.current, back: this.views.back.current };
  }

  /** Open a saved design (old four-area designs are moved onto the whole tee): history cleared, front shown. */
  async loadScene(saved: DesignScene, size: string) {
    this.canvas.discardActiveObject();
    this.view = "front";
    this.size = size;
    this.revision++;
    const scene = toTeeScene(saved, size);
    this.applyGarment(garmentOf(scene));
    // Text in a picked font draws right only once that font has loaded.
    const fonts = new Set(STUDIO_VIEWS.flatMap((v) => scene.sides[v]?.objects ?? []).map((o) => fontOf(o.fontFamily)).filter((f): f is StudioFont => !!f));
    await Promise.all([...fonts].map(loadStudioFont));
    cache.clearFontCache();
    for (const v of STUDIO_VIEWS) {
      const side = scene.sides[v];
      const json = JSON.stringify({ version: side?.version, objects: side?.objects ?? [] });
      this.views[v].past = [];
      this.views[v].future = [];
      this.views[v].current = json;
      await this.restore(v, json);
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

  // ——— For the 3D view and saving ———

  /** Called with the side whenever its canvas repaints. Returns an unsubscribe function. */
  onRender(listener: (view: StudioView) => void) {
    this.renderListeners.add(listener);
    return () => void this.renderListeners.delete(listener);
  }

  /** Which side is being edited. */
  currentView() {
    return this.view;
  }

  /**
   * A side's art as it prints (with what carries on from the other side) as a transparent canvas
   * `width` px wide (null when it has none), for the 3D tee.
   * The selected layer gets a dashed outline so it can be seen and moved on the tee.
   */
  drawView(view: StudioView, width: number, outline = true): HTMLCanvasElement | null {
    const canvas = this.views[view].canvas;
    const active = canvas.getActiveObject();
    const out = this.art(view, width);
    if (!out) return null;
    if (outline && active && view === this.view && active.visible !== false) {
      const k = width / viewLayout(this.garment, view).width;
      const ctx = out.getContext("2d")!;
      const pts = active.getCoords();
      ctx.save();
      ctx.lineWidth = Math.max(3, width / 220);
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

  /** The top visible layer under a point of a side (design units), if any. */
  layerAt(view: StudioView, x: number, y: number): string | null {
    const p = new Point(x, y);
    const hit = [...this.objects(view)].reverse().find((o) => o.visible !== false && o.containsPoint(p));
    return hit?.layerId ?? null;
  }

  /** Select a layer from the 3D view (or none): its side becomes the one being edited. */
  pick(view: StudioView, id: string | null) {
    if (view !== this.view) this.switchTo(view);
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

  /** Put the selected layer on a named spot of the side being edited, sized to fit it. */
  placeSelected(spot: Spot) {
    this.settle();
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    const box = spotBox(this.garment, this.view, spot);
    const k = Math.min(box.width / obj.getScaledWidth(), box.height / obj.getScaledHeight());
    obj.set({ scaleX: (obj.scaleX ?? 1) * k, scaleY: (obj.scaleY ?? 1) * k, angle: box.angle });
    obj.setPositionByOrigin(new Point(box.x, box.y), "center", "center");
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Mirror the selected picture left to right. */
  flipSelected() {
    this.settle();
    const obj = this.canvas.getActiveObject();
    if (!(obj instanceof FabricImage)) return;
    obj.set({ flipX: !obj.flipX });
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Copy the selected layer: beside itself, or onto the same place of the other side. */
  async copySelected(to: "same" | "other") {
    this.settle();
    const obj = this.canvas.getActiveObject() as Tagged | undefined;
    if (!obj?.layerId) return;
    const from = this.view;
    const centre = obj.getCenterPoint();
    const copy = (await obj.clone()) as Tagged;
    if (this.disposed) return;
    const target: StudioView = to === "same" ? from : from === "front" ? "back" : "front";
    const a = chestBox(this.garment, from);
    const b = chestBox(this.garment, target);
    if (this.view !== target) this.switchTo(target);
    const at = to === "same" ? new Point(centre.x + a.width * 0.12, centre.y + a.width * 0.12) : new Point(b.x + centre.x - a.x, b.y + centre.y - a.y);
    copy.setPositionByOrigin(at, "center", "center");
    if (copy instanceof IText) copy.objectCaching = TEXT_CACHING;
    this.add(copy, obj.layerKind ?? "photo", obj.layerName ?? "");
  }

  /** Grow or shrink the selected layer about its centre (buttons in the 3D view). */
  scaleSelected(factor: number) {
    this.settle();
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    const centre = obj.getCenterPoint();
    const l = viewLayout(this.garment, this.view);
    // Never bigger than the whole tee, never smaller than a few millimetres.
    const next = Math.min(Math.max((obj.scaleX ?? 1) * factor, 6 / obj.width), (l.width * 1.2) / obj.width);
    obj.set({ scaleX: next, scaleY: next * ((obj.scaleY ?? 1) / (obj.scaleX ?? 1)) });
    obj.setPositionByOrigin(centre, "center", "center");
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Turn the selected layer about its centre. */
  rotateSelected(degrees: number) {
    this.settle();
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    obj.rotate((obj.angle ?? 0) + degrees);
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }
}
