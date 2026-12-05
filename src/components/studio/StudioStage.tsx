"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { SleeveShape, TeeShape } from "@/components/ui/TeeShape";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/price";
import { isSleeve, PRINT_AREAS_CM, printAreaStyle, STUDIO_SIDES, type StudioSide } from "@/lib/studio";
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

/** Little pictures for the area tabs: where on the tee each area is. */
function AreaIcon({ side }: { side: StudioSide }) {
  const mark = { front: "M10 9h8v9h-8z", back: "M10 9h8v9h-8z", leftSleeve: "M21 6l4 3-2 3z", rightSleeve: "M7 6l-4 3 2 3z" }[side];
  return (
    <svg viewBox="0 0 28 24" className="h-4 w-5 shrink-0" aria-hidden="true">
      <path d="M9 3l2-1q3 3 6 0l2 1 7 4-3 5-3-1.5V22H9V10.5L6 12 3 7z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      {side === "back" ? <path d="M11.5 2.5q2.5 1.5 5 0" stroke="currentColor" strokeWidth="1.5" fill="none" /> : null}
      <path d={mark} fill="var(--color-brand-pink)" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/**
 * The tee with the editor laid over the chosen print area, the area tabs and the toolbar above it
 * (Figma frame 03, centre). Each area (front, back, both sleeves) has its own canvas; only the one
 * being edited shows. The 3D view (frame 03b) replaces the flat drawing and can edit every area;
 * the canvases stay mounted, hidden, so nothing is lost.
 */
export function StudioStage({ color, state, onReady, onChange }: Props) {
  const t = useTranslations("studio.canvas");
  const tStudio = useTranslations("studio");
  const locale = useLocale();
  const canvasEls = useRef<Partial<Record<StudioSide, HTMLCanvasElement | null>>>({});
  const areaEls = useRef<Partial<Record<StudioSide, HTMLDivElement | null>>>({});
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
      if (cancelled || STUDIO_SIDES.some((s) => !els[s])) return;
      ed = new StudioEditor(els as Record<StudioSide, HTMLCanvasElement>, (s) => changeRef.current(s));
      editor.current = ed;
      onReady(ed);
      // Hidden areas (and the whole stage in 3D) have no width: they are fitted when shown.
      const fit = () => {
        for (const s of STUDIO_SIDES) {
          const w = areaEls.current[s]?.clientWidth;
          if (w) ed?.resize(s, w);
        }
      };
      fit();
      ro = new ResizeObserver(fit);
      for (const s of STUDIO_SIDES) if (areaEls.current[s]) ro.observe(areaEls.current[s]!);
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

  // A little flip when another area opens in 2D.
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
  }, [state.side, view]);

  const sideName = t(state.side);
  const size = PRINT_AREAS_CM[state.side];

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

      <div role="group" aria-label={t("areas")} className="flex flex-wrap justify-center gap-1.5">
        {STUDIO_SIDES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={state.side === s}
            onClick={() => editor.current?.setSide(s)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border-2 border-ink px-3 py-1 text-sm font-bold transition-transform duration-300 ease-bouncy",
              state.side === s ? "-rotate-2 scale-105 bg-ink text-paper shadow-[3px_3px_0_var(--color-brand-pink)]" : "bg-paper hover:-translate-y-0.5",
            )}
          >
            <AreaIcon side={s} />
            {t(s)}
            {state.counts[s] > 0 && (
              <span key={state.counts[s]} className="grid h-5 min-w-5 animate-pop-in place-items-center rounded-full bg-brand-pink px-1 text-[11px] text-paper">
                {formatNumber(state.counts[s], locale)}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === "3d" && <Tee3D color={color} getEditor={getEditor} state={state} lighting={lighting} />}

      {/* The tee is a picture; the print area is never mirrored in Arabic. */}
      <div ref={stage} dir="ltr" className={cn("relative w-full max-w-[520px]", view === "3d" && "hidden")}>
        {STUDIO_SIDES.map((s) => (
          <div key={s} className={cn("relative w-full", s !== state.side && "hidden")}>
            {isSleeve(s) ? (
              <SleeveShape color={color} mirrored={s === "rightSleeve"} className="w-full drop-shadow-[6px_6px_0_rgba(0,0,0,0.12)]" />
            ) : (
              <TeeShape color={color} back={s === "back"} className="w-full drop-shadow-[6px_6px_0_rgba(0,0,0,0.12)]" />
            )}
            <div ref={(el) => void (areaEls.current[s] = el)} className="absolute" style={printAreaStyle(s)}>
              <span dir="auto" className="pointer-events-none absolute -top-5 start-0 whitespace-nowrap text-[11px] font-bold text-paper mix-blend-difference">
                {t("printArea", { width: formatNumber(PRINT_AREAS_CM[s].width, locale), height: formatNumber(PRINT_AREAS_CM[s].height, locale) })}
              </span>
              <div className="pointer-events-none absolute inset-0 rounded-sm border-2 border-dashed border-paper/90 mix-blend-difference" aria-hidden="true" />
              <canvas ref={(el) => void (canvasEls.current[s] = el)} aria-label={t("editor", { side: t(s) })} />
            </div>
          </div>
        ))}
        {(!ready || state.layers.length === 0) && (
          <p
            dir="auto"
            role={ready ? undefined : "status"}
            className={cn("pointer-events-none absolute flex items-center justify-center p-3 text-center text-xs font-bold text-paper mix-blend-difference", !ready && "animate-pulse")}
            style={printAreaStyle(state.side)}
          >
            {ready ? (isSleeve(state.side) ? t("emptySleeve") : t("empty")) : tStudio("loading")}
          </p>
        )}
        <span className="sr-only" aria-live="polite">
          {t("editing", { side: sideName, width: size.width, height: size.height })}
        </span>
      </div>

      <p className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-center text-xs font-bold">
        <span aria-hidden="true">🛡️ </span>
        {view === "3d" ? t("three.checked") : t("checked")}
      </p>
    </div>
  );
}
