"use client";

import { useLocale, useTranslations } from "next-intl";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/price";
import { designUnits, isSleeve, STUDIO_SIDES, type StudioSide } from "@/lib/studio";
import {
  AREA_ANGLES,
  AUTO_SPIN_DEG_PER_S,
  clampZoom,
  dragTurn,
  normalizeAngle,
  pointToArea,
  projector,
  rayToArea,
  TEE_MODEL,
  VIEW_ANGLES,
  viewAt,
  ZOOM,
} from "@/lib/tee-3d";
import { resolveColor } from "./color";
import type { EditorState, StudioEditor } from "./editor";
import { TeeScene, type Lighting, type PrintTexture, type TeeApi } from "./TeeScene";

type Props = {
  /** Tee colour as a theme value, e.g. "var(--color-brand-pink)". */
  color: string;
  getEditor: () => StudioEditor | null;
  state: EditorState;
  lighting: Lighting;
};

/** Texture width for each area's print: sharp on a phone, light on memory. */
const textureWidth = (side: StudioSide) => (isSleeve(side) ? 512 : 1024);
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

type Drag =
  | { kind: "spin"; id: number; x: number; startX: number; startY: number; side: StudioSide | null; moved: boolean }
  | { kind: "layer"; id: number; side: StudioSide; from: { x: number; y: number }; origin: { x: number; y: number }; startX: number; startY: number; moved: boolean; last: { x: number; y: number } };

/**
 * Figma frame 03b, and more: the tee in 3D with every print area on it. Drag the tee to spin it;
 * tap a layer on the tee to select it and drag it to move it across the cloth; the buttons below
 * grow, shrink, turn or remove it. Tapping an empty print area makes it the one new layers go to.
 */
export default function Tee3D({ color, getEditor, state, lighting }: Props) {
  const t = useTranslations("studio.canvas.three");
  const tc = useTranslations("studio.canvas");
  const locale = useLocale();
  const [angle, setAngle] = useState(AREA_ANGLES[state.side]);
  const [zoom, setZoom] = useState<number>(isSleeve(state.side) ? 1.6 : ZOOM.initial);
  const [spin, setSpin] = useState(false);
  const [prints, setPrints] = useState<Partial<Record<StudioSide, PrintTexture>>>({});
  const [colors, setColors] = useState<{ tee: string; ring: string } | null>(null);
  const [cursor, setCursor] = useState<"grab" | "move">("grab");
  const api = useRef<TeeApi | null>(null);
  const drag = useRef<Drag | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The area picked on the tee itself: the tee doesn't turn away from under the finger.
  const pickedHere = useRef<StudioSide | null>(null);

  useEffect(() => setColors({ tee: resolveColor(color), ring: resolveColor("var(--color-brand-blue)") }), [color]);

  // Redraw an area's print whenever its canvas repaints (a new layer, undo, a drag on the tee…), at most once a frame.
  useEffect(() => {
    const ed = getEditor();
    if (!ed) return;
    const dirty = new Set<StudioSide>(STUDIO_SIDES);
    let frame = 0;
    const flush = () => {
      frame = 0;
      const next: Partial<Record<StudioSide, HTMLCanvasElement | null>> = {};
      for (const s of dirty) next[s] = ed.drawArea(s, textureWidth(s));
      dirty.clear();
      setPrints((prev) => {
        const out = { ...prev };
        for (const [s, c] of Object.entries(next) as [StudioSide, HTMLCanvasElement | null][]) {
          if (!c) delete out[s];
          else out[s] = { canvas: copyInto(prev[s]?.canvas, c), version: (prev[s]?.version ?? 0) + 1 };
        }
        return out;
      });
    };
    const mark = (s: StudioSide) => {
      dirty.add(s);
      if (!frame) frame = requestAnimationFrame(flush);
    };
    flush();
    const off = ed.onRender(mark);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [getEditor]);

  // Choosing an area with the tabs turns the tee to it (and closer for the small sleeves).
  useEffect(() => {
    if (pickedHere.current === state.side) return;
    pickedHere.current = null;
    setSpin(false);
    setAngle(AREA_ANGLES[state.side]);
    setZoom((z) => (isSleeve(state.side) ? Math.max(z, 1.6) : ZOOM.initial));
  }, [state.side]);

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

  /** The print area and layer under a screen point, if any. */
  const probe = useCallback(
    (x: number, y: number) => {
      const hit = api.current?.hit(x, y);
      if (!hit) return null;
      for (const side of STUDIO_SIDES) {
        const pr = projector(side);
        // Only the cloth facing out of the area counts (not the inside or the far side).
        if (hit.normal.x * pr.normal.x + hit.normal.y * pr.normal.y + hit.normal.z * pr.normal.z < 0.15) continue;
        const at = pointToArea(side, hit.point);
        if (at) return { side, at, layer: getEditor()?.layerAt(side, at.x, at.y) ?? null };
      }
      return null;
    },
    [getEditor],
  );

  const onApi = useCallback((a: TeeApi | null) => void (api.current = a), []);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setSpin(false);
    const ed = getEditor();
    const p = probe(e.clientX, e.clientY);
    if (ed && p?.layer) {
      pickedHere.current = p.side;
      ed.pick(p.side, p.layer);
      const origin = ed.selectedPosition() ?? { x: 0, y: 0 };
      drag.current = { kind: "layer", id: e.pointerId, side: p.side, from: p.at, origin, startX: e.clientX, startY: e.clientY, moved: false, last: origin };
      return;
    }
    drag.current = { kind: "spin", id: e.pointerId, x: e.clientX, startX: e.clientX, startY: e.clientY, side: p?.side ?? null, moved: false };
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
    const ray = api.current?.ray(e.clientX, e.clientY);
    const at = ray && rayToArea(d.side, ray.origin, ray.dir);
    if (!at) return;
    // Keep at least part of the layer on its area.
    const u = designUnits(d.side);
    d.last = { x: clamp(d.origin.x + at.x - d.from.x, -u.width * 0.4, u.width * 1.4), y: clamp(d.origin.y + at.y - d.from.y, -u.height * 0.4, u.height * 1.4) };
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
    // A tap on the tee: an empty print area becomes the one being edited; elsewhere clears the selection.
    if (!d.moved) {
      if (d.side) {
        pickedHere.current = d.side;
        ed.pick(d.side, null);
      } else ed.deselect();
    }
  }

  const turnTo = (a: number) => {
    setSpin(false);
    setAngle(normalizeAngle(a));
  };
  const current = viewAt(angle);
  const degrees = formatNumber(Math.round(angle) % 360, locale);
  const selected = state.layers.find((l) => l.id === state.selectedId);
  const ed = getEditor();

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {/* A picture of the tee: never mirrored in Arabic. */}
      <div dir="ltr" className="relative w-full max-w-[520px]">
        {/* Physical left: inside the LTR picture, whatever the sticker's own language. */}
        <span dir="auto" className="absolute left-1 top-1 z-10 -rotate-3 animate-wiggle rounded-full border-2 border-ink bg-brand-lime px-2.5 py-0.5 text-[11px] font-extrabold sm:px-3 sm:py-1 sm:text-xs">
          {t("sticker")}
        </span>
        <div
          ref={box}
          role="application"
          aria-label={t("label")}
          className={cn("aspect-[400/420] w-full touch-none select-none", cursor === "move" ? "cursor-move" : "cursor-grab active:cursor-grabbing")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (drag.current = null)}
        >
          <WebGLBoundary fallback={<p className="grid size-full place-items-center p-6 text-center font-bold" dir="auto">{t("unavailable")}</p>}>
            {colors ? (
              <TeeScene
                color={colors.tee}
                ringColor={colors.ring}
                prints={prints}
                angle={angle}
                zoom={zoom}
                focus={projector(state.side).centre}
                lift={isSleeve(state.side) ? 1.6 : 0}
                lighting={lighting}
                onApi={onApi}
              />
            ) : null}
          </WebGLBoundary>
        </div>

        <div className="absolute end-0 top-1/4 flex flex-col items-center gap-1.5">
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
                turnTo(0);
              }}
            >
              ⌂
            </button>
          </div>
          <span dir="auto" className="text-[11px] font-bold text-muted">{t("autoSpin")}</span>
        </div>
        {selected && ed && (
          <div
            role="group"
            aria-label={t("editLayer")}
            dir={locale === "ar" ? "rtl" : "ltr"}
            className="absolute inset-x-2 bottom-2 flex animate-pop-in flex-wrap items-center justify-center gap-1.5 rounded-3xl border-2 border-ink bg-brand-lime px-2 py-1.5 shadow-sticker"
          >
            <span dir="auto" className="max-w-44 truncate text-sm font-extrabold">
              {selected.kind === "text" ? `“${selected.text?.trim() ?? ""}”` : selected.name}
              <span className="font-bold text-ink/60"> · {tc(state.side)}</span>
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

      <p dir="auto" className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-center text-xs font-bold">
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
        {VIEW_ANGLES.map((v) => (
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

      {/* The tee model's licence (CC BY 4.0) asks for this credit. */}
      <p dir="auto" className="text-center text-[11px] text-muted">
        {t.rich("credit", {
          model: (chunks) => (
            <a href={TEE_MODEL.credit.url} target="_blank" rel="noopener noreferrer" className="underline">
              <bdi>{chunks}</bdi>
            </a>
          ),
          who: (chunks) => <bdi>{chunks}</bdi>,
          license: (chunks) => (
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline">
              {chunks}
            </a>
          ),
          title: TEE_MODEL.credit.title,
          author: TEE_MODEL.credit.author,
        })}
      </p>
    </div>
  );
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Copy a freshly drawn print into the area's own canvas (same size every time), so the 3D tee keeps
 * one texture per area and only uploads new pixels.
 */
function copyInto(target: HTMLCanvasElement | undefined, src: HTMLCanvasElement) {
  const c = target && target.width === src.width && target.height === src.height ? target : document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0);
  return c;
}
