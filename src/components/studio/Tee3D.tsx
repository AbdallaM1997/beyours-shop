"use client";

import { useLocale, useTranslations } from "next-intl";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/price";
import type { StudioSide } from "@/lib/studio";
import { AUTO_SPIN_DEG_PER_S, clampZoom, dragTurn, normalizeAngle, VIEW_ANGLES, viewAt, ZOOM } from "@/lib/tee-3d";
import { resolveColor } from "./color";
import { renderSides } from "./export";
import { TeeScene, type Lighting } from "./TeeScene";

type Props = {
  /** Tee colour as a theme value, e.g. "var(--color-brand-pink)". */
  color: string;
  /** Current scenes from the editor (read when `revision` changes). */
  getScenes: () => Record<StudioSide, string> | null;
  revision: number;
  /** Side open in the editor: the preview starts facing it. */
  side: StudioSide;
  lighting: Lighting;
};

/** Texture width for each side's print: sharp on a phone, light on memory. */
const TEXTURE_PX = 1024;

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

const round = "grid size-8 sm:size-10 place-items-center rounded-full border-2 border-ink bg-paper text-lg font-extrabold disabled:opacity-40";

/** Figma frame 03b: the tee in 3D with drag-to-spin, a 0–360° slider, quick turns and zoom. */
export default function Tee3D({ color, getScenes, revision, side, lighting }: Props) {
  const t = useTranslations("studio.canvas.three");
  const locale = useLocale();
  const [angle, setAngle] = useState(side === "back" ? 180 : 0);
  const [zoom, setZoom] = useState<number>(ZOOM.initial);
  const [spin, setSpin] = useState(false);
  const [prints, setPrints] = useState<Partial<Record<StudioSide, HTMLCanvasElement>>>({});
  const [colors, setColors] = useState<{ tee: string; ring: string } | null>(null);
  const drag = useRef<{ x: number; id: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => setColors({ tee: resolveColor(color), ring: resolveColor("var(--color-brand-blue)") }), [color]);

  // Redraw the prints after each change in the editor (undo, a new layer, hiding one…).
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const scenes = getScenes();
      if (!scenes) return;
      try {
        const out = await renderSides(scenes, TEXTURE_PX);
        if (live) setPrints(out);
      } catch (err) {
        console.error("3D preview: couldn't draw the prints", err);
      }
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [getScenes, revision]);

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

  const turnTo = (a: number) => {
    setSpin(false);
    setAngle(normalizeAngle(a));
  };
  const current = viewAt(angle);
  const degrees = formatNumber(Math.round(angle) % 360, locale);

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {/* A picture of the tee: never mirrored in Arabic. */}
      <div dir="ltr" className="relative w-full max-w-[520px]">
        {/* Physical left: inside the LTR picture, whatever the sticker's own language. */}
        <span dir="auto" className="absolute left-1 top-1 z-10 -rotate-3 rounded-full border-2 border-ink bg-brand-lime px-2.5 py-0.5 text-[11px] font-extrabold sm:px-3 sm:py-1 sm:text-xs">
          {t("sticker")}
        </span>
        <div
          ref={box}
          role="img"
          aria-label={t("label")}
          className="aspect-[400/420] w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, id: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
            setSpin(false);
          }}
          onPointerMove={(e) => {
            if (drag.current?.id !== e.pointerId) return;
            const dx = e.clientX - drag.current.x;
            drag.current.x = e.clientX;
            setAngle((a) => normalizeAngle(a + dragTurn(dx, box.current?.clientWidth ?? 0)));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <WebGLBoundary
            fallback={<p className="grid size-full place-items-center p-6 text-center font-bold" dir="auto">{t("unavailable")}</p>}
          >
            {colors ? (
              <TeeScene color={colors.tee} ringColor={colors.ring} prints={prints} angle={angle} zoom={zoom} lighting={lighting} />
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
              ⟳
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
      </div>

      <p dir="auto" className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-xs font-bold">
        <span aria-hidden="true">↔ </span>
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
            className={cn("rounded-full border-2 border-ink px-3 py-1 text-sm font-bold", current === v.id ? "bg-ink text-paper" : "bg-paper")}
          >
            {t(v.id)}
          </button>
        ))}
      </div>
    </div>
  );
}
