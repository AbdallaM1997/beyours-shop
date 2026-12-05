"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { TeeShape } from "@/components/ui/TeeShape";
import { cn } from "@/lib/cn";
import { printAreaStyle, STUDIO_SIDES, type StudioSide } from "@/lib/studio";
import type { EditorState, StudioEditor } from "./editor";
import type { Lighting } from "./TeeScene";

function Loading3D() {
  const t = useTranslations("studio.canvas.three");
  return (
    <p role="status" className="grid aspect-[400/420] w-full max-w-[520px] place-items-center font-bold text-muted">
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

const toolButton = "rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-40";

/**
 * The tee with the editor laid over its print area, and the toolbar above it (Figma frame 03, centre).
 * The 3D view (frame 03b) replaces the flat tee; the editor stays mounted, hidden, so nothing is lost.
 */
export function StudioStage({ color, state, onReady, onChange }: Props) {
  const t = useTranslations("studio.canvas");
  const tStudio = useTranslations("studio");
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const editor = useRef<StudioEditor | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [lighting, setLighting] = useState<Lighting>("studio");
  const getScenes = useCallback(() => editor.current?.scene() ?? null, []);

  // Fabric is big, so the editor code downloads after the page shows: the panels, toolbar and tee
  // render on the server and the canvas comes alive when the code arrives.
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
      if (cancelled || !canvasEl.current) return;
      ed = new StudioEditor(canvasEl.current, (s) => changeRef.current(s));
      editor.current = ed;
      onReady(ed);
      // Skipped while the 3D view hides the flat tee (width 0).
      const fit = () => area.current?.clientWidth && ed?.resize(area.current.clientWidth);
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(area.current!);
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

  const sideName = t(state.side);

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
        {view === "2d" && STUDIO_SIDES.map((s: StudioSide) => (
          <button
            key={s}
            type="button"
            aria-pressed={state.side === s}
            onClick={() => editor.current?.setSide(s)}
            className={cn(toolButton, state.side === s ? "bg-ink text-paper" : "text-ink")}
          >
            {t(s)}
          </button>
        ))}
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

      {view === "3d" && <Tee3D color={color} getScenes={getScenes} revision={state.revision} side={state.side} lighting={lighting} />}

      {/* The tee is a picture; the print area is never mirrored in Arabic. */}
      <div dir="ltr" className={cn("relative w-full max-w-[520px]", view === "3d" && "hidden")}>
        <TeeShape color={color} className="w-full drop-shadow-[6px_6px_0_rgba(0,0,0,0.12)]" />
        <div ref={area} className="absolute" style={printAreaStyle()}>
          <span dir="auto" className="pointer-events-none absolute -top-5 start-0 whitespace-nowrap text-[11px] font-bold text-paper mix-blend-difference">
            {t("printArea")}
          </span>
          <div className="pointer-events-none absolute inset-0 rounded-sm border-2 border-dashed border-paper/90 mix-blend-difference" aria-hidden="true" />
          <canvas ref={canvasEl} aria-label={t("editor", { side: sideName })} />
          {(!ready || state.layers.length === 0) && (
            <p
              dir="auto"
              role={ready ? undefined : "status"}
              className={cn(
                "pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-xs font-bold text-paper mix-blend-difference",
                !ready && "animate-pulse",
              )}
            >
              {ready ? t("empty") : tStudio("loading")}
            </p>
          )}
        </div>
      </div>

      <p className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-center text-xs font-bold">
        <span aria-hidden="true">🛡️ </span>
        {view === "3d" ? t("three.checked") : t("checked")}
      </p>
    </div>
  );
}
