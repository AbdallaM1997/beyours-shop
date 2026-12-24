"use client";

import { useLocale, useTranslations } from "next-intl";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Garment } from "@/lib/garments";
import { formatNumber } from "@/lib/price";
import { AUTO_SPIN_DEG_PER_S, clampZoom, dragTurn, normalizeAngle, VIEW_ANGLES, VIEW_FACING, VIEW_FOCUS, viewAt, ZOOM } from "@/lib/tee-3d";
import { backdropColor, hasWall, patternOf, type StudioScene } from "@/lib/studio-scene";
import { fromTexture, STUDIO_VIEWS, textureTransform, viewLayout, type StudioView } from "@/lib/tee-pattern";
import { reducedMotion } from "@/components/motion/effects";
import { paintBackdrop } from "./backdrop";
import { resolveColor } from "./color";
import type { EditorState, StudioEditor } from "./editor";
import { drawsInSoftware } from "./software-gl";
import { TeeScene, type TeeTexture, type TeeApi } from "./TeeScene";

type Props = {
  /** Tee colour as a theme value, e.g. "var(--color-brand-pink)". */
  color: string;
  getEditor: () => StudioEditor | null;
  state: EditorState;
  scene: StudioScene;
  /** The flat editor is open below: a shorter 3D view with only zoom and spin. */
  compact: boolean;
  /** Size of the 3D box (shared with its placeholder, so nothing jumps). */
  boxClass: string;
  /** Goes up for each "Knit it" press. */
  knitRun: number;
  /** Hands over a function that takes a picture of the set (null when 3D is gone). */
  onCamera: (take: (() => Promise<Blob | null>) | null) => void;
};

/** The tee's texture (square) and each side's art drawn into it: sharp on a phone, light on memory. */
const TEXTURE_PX = 2048;
/** The same without a graphics card, where every upload is slow. */
const LIGHT_TEXTURE_PX = 1024;
const ART_PX = 1400;
/** A press that moves less than this (CSS px) is a tap, not a drag. */
const TAP_PX = 6;

/** Shows the 2D fallback note when the browser has no WebGL (old phones, some privacy settings). */
class WebGLBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const round =
  "grid size-8 sm:size-10 place-items-center rounded-full border-2 border-ink bg-paper text-lg font-extrabold transition-transform duration-200 ease-bouncy hover:scale-110 active:scale-90 disabled:opacity-40";
const tool = "grid size-9 sm:size-10 place-items-center rounded-full border-2 border-ink text-lg font-extrabold transition-transform duration-200 ease-bouncy hover:-translate-y-0.5 active:scale-90";

type Pt = { x: number; y: number };
type Drag =
  | { kind: "spin"; id: number; x: number; startX: number; startY: number; view: StudioView | null; moved: boolean }
  | { kind: "layer"; id: number; view: StudioView; from: Pt; origin: Pt; startX: number; startY: number; moved: boolean; last: Pt };

/**
 * Paint the tee's texture: every fabric piece in the tee colour, then each side's art through the
 * pattern (flat tee → texture coordinates), trimmed to its piece.
 */
function paintTexture(target: HTMLCanvasElement, garment: Garment, color: string, art: Partial<Record<StudioView, HTMLCanvasElement>>) {
  const px = drawsInSoftware() ? LIGHT_TEXTURE_PX : TEXTURE_PX;
  target.width = px;
  target.height = px;
  const ctx = target.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, px, px);
  for (const view of STUDIO_VIEWS) {
    const img = art[view];
    if (!img) continue;
    const l = viewLayout(garment, view);
    for (const part of l.parts) {
      const m = textureTransform(garment, part.part, px);
      ctx.save();
      ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.beginPath();
      part.piece.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, 0, 0, l.width, l.height);
      ctx.restore();
    }
  }
}

/**
 * Figma frame 03b, and more: the tee in 3D with the design on it, sleeves included. Drag the tee to
 * spin it; tap a layer on the tee to select it and drag it to move it across the cloth; the buttons
 * below grow, shrink, turn or remove it. Tapping the empty back (or front) makes it the side new
 * layers go to.
 */
export default function Tee3D({ color, getEditor, state, scene: set, compact, boxClass, knitRun, onCamera }: Props) {
  const t = useTranslations("studio.canvas.three");
  const tc = useTranslations("studio.canvas");
  const locale = useLocale();
  const [angle, setAngle] = useState(VIEW_FACING[state.view]);
  const [zoom, setZoom] = useState<number>(ZOOM.initial);
  const [spin, setSpin] = useState(false);
  const [texture, setTexture] = useState<TeeTexture | null>(null);
  const [colors, setColors] = useState<{ tee: string; ring: string } | null>(null);
  const [cursor, setCursor] = useState<"grab" | "move">("grab");
  // Draw only while on screen (the page scrolls past it, or a phone's battery).
  const [onScreen, setOnScreen] = useState(true);
  const api = useRef<TeeApi | null>(null);
  const drag = useRef<Drag | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The side picked on the tee itself: the tee doesn't turn away from under the finger.
  const pickedHere = useRef<StudioView | null>(null);

  useEffect(() => setColors({ tee: resolveColor(color), ring: resolveColor("var(--color-brand-blue)") }), [color]);
  const garment = state.garment;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Repaint the tee whenever a side's canvas repaints (a new layer, undo, a drag on the tee…), at most once a frame.
  useEffect(() => {
    const ed = getEditor();
    if (!ed || !colors) return;
    const art: Partial<Record<StudioView, HTMLCanvasElement>> = {};
    const dirty = new Set<StudioView>(STUDIO_VIEWS);
    const canvas = document.createElement("canvas");
    let version = 0;
    let frame = 0;
    const flush = () => {
      frame = 0;
      for (const v of dirty) {
        const c = ed.drawView(v, ART_PX);
        if (c) art[v] = c;
        else delete art[v];
      }
      dirty.clear();
      paintTexture(canvas, garment, colors.tee, art);
      setTexture({ canvas, version: ++version });
    };
    const mark = (v: StudioView) => {
      dirty.add(v);
      if (!frame) frame = requestAnimationFrame(flush);
    };
    flush();
    const off = ed.onRender(mark);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [getEditor, colors, garment]);

  // Switching sides with the Front / Back buttons turns the tee to it.
  useEffect(() => {
    if (pickedHere.current === state.view) return;
    pickedHere.current = null;
    setSpin(false);
    setAngle(VIEW_FACING[state.view]);
  }, [state.view]);

  useEffect(() => {
    if (!spin) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Worked out before the state update runs: `last` moves on right after.
      const step = ((now - last) / 1000) * AUTO_SPIN_DEG_PER_S;
      last = now;
      setAngle((a) => normalizeAngle(a + step));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [spin]);

  /** The side, the point on the flat tee (design units) and the layer under a screen point, if on the fabric. */
  const probe = useCallback(
    (x: number, y: number) => {
      const hit = api.current?.hit(x, y);
      const at = hit && fromTexture(state.garment, hit.uv);
      if (!at) return null;
      return { view: at.view, at: at.point, layer: getEditor()?.layerAt(at.view, at.point.x, at.point.y) ?? null };
    },
    [getEditor, state.garment],
  );

  const onApi = useCallback((a: TeeApi | null) => void (api.current = a), []);

  // The wall behind the garment, painted again when the set or the box's size changes.
  const wall = useRef<HTMLCanvasElement>(null);
  const walled = hasWall(set);
  useEffect(() => {
    const el = wall.current;
    if (!el || !walled) return;
    const paint = () => {
      const k = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * k);
      el.height = Math.round(el.clientHeight * k);
      if (el.width && el.height) paintBackdrop(el.getContext("2d")!, el.width, el.height, resolveColor(backdropColor(set.backdrop)), patternOf(set.lighting));
    };
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    return () => ro.disconnect();
  }, [set, walled]);

  // A picture of the set as it stands, without the selection outline.
  useEffect(() => {
    onCamera(async () => {
      getEditor()?.deselect();
      // The outline leaves the cloth on the next repaint, which the 3D view shows a frame later.
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
      const tee = api.current?.capture();
      if (!tee) return null;
      const out = document.createElement("canvas");
      // At least 1600 px tall, sharp enough to share.
      const k = Math.max(1, 1600 / tee.height);
      out.width = Math.round(tee.width * k);
      out.height = Math.round(tee.height * k);
      const ctx = out.getContext("2d")!;
      paintBackdrop(ctx, out.width, out.height, resolveColor(backdropColor(set.backdrop)), patternOf(set.lighting));
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(tee, 0, 0, out.width, out.height);
      return new Promise((r) => out.toBlob(r, "image/png"));
    });
    return () => onCamera(null);
  }, [getEditor, onCamera, set]);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setSpin(false);
    const ed = getEditor();
    const p = probe(e.clientX, e.clientY);
    if (ed && p?.layer) {
      pickedHere.current = p.view;
      ed.pick(p.view, p.layer);
      const origin = ed.selectedPosition() ?? { x: 0, y: 0 };
      drag.current = { kind: "layer", id: e.pointerId, view: p.view, from: p.at, origin, startX: e.clientX, startY: e.clientY, moved: false, last: origin };
      return;
    }
    drag.current = { kind: "spin", id: e.pointerId, x: e.clientX, startX: e.clientX, startY: e.clientY, view: p?.view ?? null, moved: false };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) {
      // Hovering: a hand over the tee, arrows over a layer.
      if (e.pointerType === "mouse") setCursor(probe(e.clientX, e.clientY)?.layer ? "move" : "grab");
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < TAP_PX) return;
    d.moved = true;
    if (d.kind === "spin") {
      const dx = e.clientX - d.x;
      d.x = e.clientX;
      setAngle((a) => normalizeAngle(a + dragTurn(dx, box.current?.clientWidth ?? 0)));
      return;
    }
    // Follow the finger across the fabric of the same side (off the tee, or round the other side, it waits).
    const p = probe(e.clientX, e.clientY);
    if (!p || p.view !== d.view) return;
    const l = viewLayout(state.garment, d.view);
    d.last = { x: clamp(d.origin.x + p.at.x - d.from.x, 0, l.width), y: clamp(d.origin.y + p.at.y - d.from.y, 0, l.height) };
    getEditor()?.moveSelectedTo(d.last.x, d.last.y, false);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const ed = getEditor();
    if (!ed) return;
    if (d.kind === "layer") {
      if (d.moved) ed.moveSelectedTo(d.last.x, d.last.y, true);
      return;
    }
    // A tap on the tee: that side becomes the one being edited (nothing selected); off the tee clears the selection.
    if (!d.moved) {
      if (d.view) {
        pickedHere.current = d.view;
        ed.pick(d.view, null);
      } else ed.deselect();
    }
  }

  const turnTo = (a: number) => {
    setSpin(false);
    setAngle(normalizeAngle(a));
  };
  /** Front / Back: edit that side, and the tee turns to it (also when it is already that side but turned away). */
  const showSide = (v: StudioView) => {
    pickedHere.current = null;
    getEditor()?.setView(v);
    turnTo(VIEW_FACING[v]);
  };
  const current = viewAt(angle);
  const degrees = formatNumber(Math.round(angle) % 360, locale);
  const selected = state.layers.find((l) => l.id === state.selectedId);
  const ed = getEditor();

  const scene = (
    <WebGLBoundary fallback={<p className="grid size-full place-items-center p-3 text-center text-xs font-bold" dir="auto">{t("unavailable")}</p>}>
      {colors ? (
        <TeeScene
          garment={garment}
          color={colors.tee}
          ringColor={colors.ring}
          texture={texture}
          angle={angle}
          zoom={zoom}
          focus={VIEW_FOCUS[state.view]}
          lighting={set.lighting}
          ring={!walled}
          knitRun={knitRun}
          knitTurn={!reducedMotion()}
          paused={!onScreen}
          onApi={onApi}
        />
      ) : null}
    </WebGLBoundary>
  );

  const sides = (
    <div role="group" aria-label={t("sides")} className="flex justify-center gap-1.5">
      {STUDIO_VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={state.view === v}
          onClick={() => showSide(v)}
          className={cn(
            "rounded-full border-2 border-ink px-4 py-1 text-sm font-bold transition-transform duration-200 ease-bouncy active:scale-90",
            state.view === v ? "bg-ink text-paper" : "bg-paper",
          )}
        >
          {tc(v)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {/* A picture of the tee: never mirrored in Arabic. */}
      <div dir="ltr" className={cn("relative w-full overflow-hidden rounded-3xl", walled && "ring-[3px] ring-ink")}>
        {walled && <canvas ref={wall} className="absolute inset-0 size-full" aria-hidden="true" />}
        {!compact && (
          // Physical left: inside the LTR picture, whatever the sticker's own language.
          <span dir="auto" className="absolute left-1 top-1 z-10 -rotate-3 animate-wiggle rounded-full border-2 border-ink bg-brand-lime px-2.5 py-0.5 text-[11px] font-extrabold sm:px-3 sm:py-1 sm:text-xs">
            {t("sticker")}
          </span>
        )}
        <div
          ref={box}
          role="application"
          aria-label={t("label")}
          className={cn(boxClass, "relative w-full touch-none select-none", cursor === "move" ? "cursor-move" : "cursor-grab active:cursor-grabbing")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (drag.current = null)}
        >
          {scene}
        </div>

          <div className="absolute end-2 top-1/2 -translate-y-1/2">
            <div className="flex flex-col gap-1 rounded-full border-2 border-ink bg-paper p-1">
              <button type="button" className={round} aria-label={t("zoomIn")} disabled={zoom >= ZOOM.max} onClick={() => setZoom((z) => clampZoom(z + ZOOM.step))}>
                +
              </button>
              <button type="button" className={round} aria-label={t("zoomOut")} disabled={zoom <= ZOOM.min} onClick={() => setZoom((z) => clampZoom(z - ZOOM.step))}>
                −
              </button>
              <button type="button" className={cn(round, spin && "bg-ink text-paper")} aria-label={t("autoSpin")} aria-pressed={spin} onClick={() => setSpin((s) => !s)}>
                <span className={cn("inline-block", spin && "animate-spin")}>⟳</span>
              </button>
              <button
                type="button"
                className={round}
                aria-label={t("reset")}
                onClick={() => {
                  setZoom(ZOOM.initial);
                  turnTo(VIEW_FACING[state.view]);
                }}
              >
                ⌂
              </button>
            </div>
          </div>
        {!compact && selected && ed && (
          <div
            role="group"
            aria-label={t("editLayer")}
            dir={locale === "ar" ? "rtl" : "ltr"}
            className="absolute inset-x-2 bottom-2 flex animate-pop-in flex-wrap items-center justify-center gap-1.5 rounded-3xl border-2 border-ink bg-brand-lime px-2 py-1.5 shadow-sticker"
          >
            <span dir="auto" className="max-w-44 truncate text-sm font-extrabold">
              {selected.kind === "text" ? `“${selected.text?.trim() ?? ""}”` : selected.name}
              <span className="font-bold text-ink/60"> · {tc(state.view)}</span>
            </span>
            <button type="button" className={cn(tool, "bg-paper")} aria-label={t("smaller")} onClick={() => ed.scaleSelected(1 / 1.15)}>
              −
            </button>
            <button type="button" className={cn(tool, "bg-paper")} aria-label={t("bigger")} onClick={() => ed.scaleSelected(1.15)}>
              +
            </button>
            <button type="button" className={cn(tool, "bg-paper")} aria-label={t("turnLeft")} onClick={() => ed.rotateSelected(-15)}>
              ↺
            </button>
            <button type="button" className={cn(tool, "bg-paper")} aria-label={t("turnRight")} onClick={() => ed.rotateSelected(15)}>
              ↻
            </button>
            <button type="button" className={cn(tool, "bg-brand-pink text-paper")} aria-label={t("removeLayer")} onClick={() => ed.remove(selected.id)}>
              ✕
            </button>
            <button type="button" className="rounded-full px-1.5 text-sm font-bold underline" onClick={() => ed.deselect()}>
              {t("done")}
            </button>
          </div>
        )}
      </div>

      {!compact && (
        <>
          {sides}
          <p dir="auto" className="text-center text-xs font-bold text-muted">
            <span aria-hidden="true">👆 </span>
            {t("drag")}
          </p>
          {/* 0° on the left like the slider itself, in both languages. */}
          <label dir="ltr" className="flex w-full max-w-sm items-center gap-3 text-xs font-bold">
            <span className="sr-only">{t("angle")}</span>
            <span aria-hidden="true">{formatNumber(0, locale)}°</span>
            <input
              type="range"
              min={0}
              max={359}
              step={1}
              value={Math.round(angle) % 360}
              aria-valuetext={`${degrees}°`}
              onChange={(e) => turnTo(Number(e.target.value))}
              className="h-2 flex-1 cursor-pointer accent-brand-blue"
            />
            <span aria-hidden="true">{formatNumber(360, locale)}°</span>
            <span className="w-10 rounded-full bg-ink py-0.5 text-center text-paper">{degrees}°</span>
          </label>

          <div className="flex flex-wrap justify-center gap-1.5">
            {VIEW_ANGLES.filter((v) => v.id !== "front" && v.id !== "back").map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={current === v.id}
                onClick={() => turnTo(v.angle)}
                className={cn(
                  "rounded-full border-2 border-ink px-3 py-1 text-sm font-bold transition-transform duration-200 ease-bouncy active:scale-90",
                  current === v.id ? "bg-ink text-paper" : "bg-paper",
                )}
              >
                {t(v.id)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
