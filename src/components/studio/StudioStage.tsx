"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/price";
import { chestBox, STUDIO_VIEWS, viewLayout, type Pt, type StudioView } from "@/lib/tee-pattern";
import { reducedMotion } from "@/components/motion/effects";
import type { EditorState, StudioEditor } from "./editor";
import type { Lighting } from "./TeeScene";

function Loading3D() {
  const t = useTranslations("studio.canvas.three");
  return (
    <p role="status" className="grid aspect-[400/420] w-full max-w-[520px] animate-pulse place-items-center font-bold text-muted">
      {t("loading")}
    </p>
  );
}

// three.js is big: it loads only when someone opens the 3D view.
const Tee3D = dynamic(() => import("./Tee3D"), { ssr: false, loading: Loading3D });

type Props = {
  color: string;
  state: EditorState;
  onReady: (editor: StudioEditor) => void;
  onChange: (state: EditorState) => void;
};

const toolButton = "rounded-full px-3 py-1.5 text-sm font-bold transition-transform duration-200 ease-bouncy active:scale-90 disabled:opacity-40";

const points = (pts: readonly Pt[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

/** The tee laid flat (front or back), drawn from the 3D tee's sewing pattern so 2D, 3D and print agree. */
function FlatTee({ view, color }: { view: StudioView; color: string }) {
  const l = viewLayout(view);
  // The body first, so the sleeves' seams draw over it.
  const parts = [...l.parts].reverse();
  return (
    <svg viewBox={`0 0 ${l.width.toFixed(1)} ${l.height.toFixed(1)}`} className="w-full drop-shadow-[6px_6px_0_rgba(0,0,0,0.12)]" aria-hidden="true">
      {parts.map((p) => (
        <polygon key={p.part} points={points(p.outline)} fill={color} stroke="#000" strokeWidth={6} strokeLinejoin="round" />
      ))}
      {/* The collar rib along the neckline. */}
      <polyline points={points(l.neck)} fill="none" stroke="#000" strokeWidth={6} strokeLinejoin="round" />
      <polyline points={points(l.neck.map((p) => ({ x: p.x, y: p.y + 14 })))} fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={3} strokeLinejoin="round" />
    </svg>
  );
}

/** Little pictures for the Front / Back switch. */
function SideIcon({ view }: { view: StudioView }) {
  return (
    <svg viewBox="0 0 28 24" className="h-4 w-5 shrink-0" aria-hidden="true">
      <path d="M9 3l2-1q3 3 6 0l2 1 7 4-3 5-3-1.5V22H9V10.5L6 12 3 7z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      {view === "back" ? <path d="M11.5 2.5q2.5 1.5 5 0" stroke="currentColor" strokeWidth="1.5" fill="none" /> : <path d="M11 2q3 4 6 0" stroke="currentColor" strokeWidth="1.5" fill="none" />}
    </svg>
  );
}

/** Where the "add something" hint goes on a side: over the chest, as CSS percentages. */
function hintStyle(view: StudioView) {
  const l = viewLayout(view);
  const b = chestBox(view);
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;
  return { left: pct(b.x, l.width), top: pct(b.y, l.height), width: pct(b.width, l.width), height: pct(b.height * 0.6, l.height) };
}

/**
 * The tee laid flat with the editor over all of it, the Front / Back switch and the toolbar above
 * it (Figma frame 03, centre). There are no print-area boxes: layers go anywhere on the tee,
 * sleeves included, and anything off the tee is trimmed. Each side has its own canvas; only the one
 * being edited shows. The 3D view (frame 03b) replaces the flat drawing and can edit both sides;
 * the canvases stay mounted, hidden, so nothing is lost.
 */
export function StudioStage({ color, state, onReady, onChange }: Props) {
  const t = useTranslations("studio.canvas");
  const tStudio = useTranslations("studio");
  const locale = useLocale();
  const canvasEls = useRef<Partial<Record<StudioView, HTMLCanvasElement | null>>>({});
  const areaEls = useRef<Partial<Record<StudioView, HTMLDivElement | null>>>({});
  const stage = useRef<HTMLDivElement>(null);
  const editor = useRef<StudioEditor | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [lighting, setLighting] = useState<Lighting>("studio");
  const getEditor = useCallback(() => editor.current, []);

  // Fabric is big, so the editor code downloads after the page shows: the panels, toolbar and tee
  // render on the server and the canvases come alive when the code arrives.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let ed: StudioEditor | null = null;
    let ro: ResizeObserver | null = null;
    let cancelled = false;
    // Delete / Backspace removes the selected layer (not while typing in a field or a text layer).
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && ed?.removeSelected()) e.preventDefault();
    };
    void import("./editor").then(({ StudioEditor }) => {
      const els = canvasEls.current;
      if (cancelled || STUDIO_VIEWS.some((v) => !els[v])) return;
      ed = new StudioEditor(els as Record<StudioView, HTMLCanvasElement>, (s) => changeRef.current(s));
      editor.current = ed;
      onReady(ed);
      // A hidden side (and the whole stage in 3D) has no width: it is fitted when shown.
      const fit = () => {
        for (const v of STUDIO_VIEWS) {
          const w = areaEls.current[v]?.clientWidth;
          if (w) ed?.resize(v, w);
        }
      };
      fit();
      ro = new ResizeObserver(fit);
      for (const v of STUDIO_VIEWS) if (areaEls.current[v]) ro.observe(areaEls.current[v]!);
      window.addEventListener("keydown", onKey);
      setReady(true);
    });
    return () => {
      cancelled = true;
      ro?.disconnect();
      window.removeEventListener("keydown", onKey);
      ed?.dispose();
      editor.current = null;
    };
    // The editor is created once; callbacks go through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A little flip when the other side opens in 2D.
  const firstSide = useRef(true);
  useEffect(() => {
    if (firstSide.current) {
      firstSide.current = false;
      return;
    }
    if (view !== "2d" || reducedMotion()) return;
    stage.current?.animate(
      [
        { transform: "perspective(900px) rotateY(-70deg) scale(0.9)", opacity: 0.3 },
        { transform: "perspective(900px) rotateY(8deg) scale(1.02)", opacity: 1, offset: 0.7 },
        { transform: "none" },
      ],
      { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [state.view, view]);

  return (
    <div className="flex flex-col items-center gap-4" aria-busy={!ready}>
      <div role="toolbar" aria-label={t("toolbar")} className="flex flex-wrap items-center justify-center gap-1 rounded-3xl border-2 border-ink bg-paper p-1">
        <div role="group" aria-label={t("views")} className="flex gap-0.5 rounded-full bg-mist p-0.5">
          {(["2d", "3d"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(toolButton, view === v ? (v === "3d" ? "bg-brand-lime text-ink" : "bg-ink text-paper") : "text-ink")}
            >
              {t(v === "2d" ? "view2d" : "view3d")}
            </button>
          ))}
        </div>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        <button type="button" className={toolButton} disabled={!state.canUndo} onClick={() => editor.current?.undo()}>
          <span aria-hidden="true">↶ </span>
          {t("undo")}
        </button>
        <button type="button" className={toolButton} disabled={!state.canRedo} onClick={() => editor.current?.redo()}>
          <span aria-hidden="true">↷ </span>
          {t("redo")}
        </button>
        {view === "3d" && (
          <button
            type="button"
            className={cn(toolButton, lighting === "sun" && "bg-brand-yellow")}
            aria-pressed={lighting === "sun"}
            onClick={() => setLighting((l) => (l === "studio" ? "sun" : "studio"))}
          >
            <span aria-hidden="true">☀ </span>
            {t("lighting")}
          </button>
        )}
      </div>

      <div role="group" aria-label={t("sides")} className="flex flex-wrap justify-center gap-1.5">
        {STUDIO_VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={state.view === v}
            onClick={() => editor.current?.setView(v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border-2 border-ink px-4 py-1 text-sm font-bold transition-transform duration-300 ease-bouncy",
              state.view === v ? "-rotate-2 scale-105 bg-ink text-paper shadow-[3px_3px_0_var(--color-brand-pink)]" : "bg-paper hover:-translate-y-0.5",
            )}
          >
            <SideIcon view={v} />
            {t(v)}
            {state.counts[v] > 0 && (
              <span key={state.counts[v]} className="grid h-5 min-w-5 animate-pop-in place-items-center rounded-full bg-brand-pink px-1 text-[11px] text-paper">
                {formatNumber(state.counts[v], locale)}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === "3d" && <Tee3D color={color} getEditor={getEditor} state={state} lighting={lighting} />}

      {/* The tee is a picture: never mirrored in Arabic. */}
      <div ref={stage} dir="ltr" className={cn("relative w-full max-w-[520px]", view === "3d" && "hidden")}>
        {STUDIO_VIEWS.map((v) => (
          <div key={v} className={cn("relative w-full", v !== state.view && "hidden")}>
            <FlatTee view={v} color={color} />
            <div ref={(el) => void (areaEls.current[v] = el)} className="absolute inset-0">
              <canvas ref={(el) => void (canvasEls.current[v] = el)} aria-label={t("editor", { side: t(v) })} />
            </div>
          </div>
        ))}
        {(!ready || state.layers.length === 0) && (
          <p
            dir="auto"
            role={ready ? undefined : "status"}
            className={cn("pointer-events-none absolute flex items-center justify-center p-3 text-center text-xs font-bold text-paper mix-blend-difference", !ready && "animate-pulse")}
            style={hintStyle(state.view)}
          >
            {ready ? t("empty") : tStudio("loading")}
          </p>
        )}
        <span className="sr-only" aria-live="polite">
          {t("editing", { side: t(state.view) })}
        </span>
      </div>

      <p dir="auto" className="-mt-2 text-center text-xs font-bold text-muted">
        <span aria-hidden="true">✨ </span>
        {t("anywhere")}
      </p>

      <p className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-center text-xs font-bold">
        <span aria-hidden="true">🛡️ </span>
        {view === "3d" ? t("three.checked") : t("checked")}
      </p>
    </div>
  );
}
