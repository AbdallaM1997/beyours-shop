"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { TeeShape } from "@/components/ui/TeeShape";
import { cn } from "@/lib/cn";
import { printAreaStyle, STUDIO_SIDES, type StudioSide } from "@/lib/studio";
import { StudioEditor, type EditorState } from "./editor";

type Props = {
  color: string;
  state: EditorState;
  onReady: (editor: StudioEditor) => void;
  onChange: (state: EditorState) => void;
};

const toolButton = "rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-40";

/** The tee with the editor laid over its print area, and the toolbar above it (Figma frame 03, centre). */
export function StudioStage({ color, state, onReady, onChange }: Props) {
  const t = useTranslations("studio.canvas");
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const editor = useRef<StudioEditor | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    const ed = new StudioEditor(canvasEl.current!, (s) => changeRef.current(s));
    editor.current = ed;
    onReady(ed);
    const fit = () => area.current && ed.resize(area.current.clientWidth);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(area.current!);
    // Delete / Backspace removes the selected layer (not while typing in a field or a text layer).
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && ed.removeSelected()) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      ed.dispose();
      editor.current = null;
    };
    // The editor is created once; callbacks go through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sideName = t(state.side);

  return (
    <div className="flex flex-col items-center gap-4">
      <div role="toolbar" aria-label={t("toolbar")} className="flex items-center gap-1 rounded-full border-2 border-ink bg-paper p-1">
        {STUDIO_SIDES.map((s: StudioSide) => (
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
      </div>

      {/* The tee is a picture; the print area is never mirrored in Arabic. */}
      <div dir="ltr" className="relative w-full max-w-[520px]">
        <TeeShape color={color} className="w-full drop-shadow-[6px_6px_0_rgba(0,0,0,0.12)]" />
        <div ref={area} className="absolute" style={printAreaStyle()}>
          <span dir="auto" className="pointer-events-none absolute -top-5 start-0 whitespace-nowrap text-[11px] font-bold text-paper mix-blend-difference">
            {t("printArea")}
          </span>
          <div className="pointer-events-none absolute inset-0 rounded-sm border-2 border-dashed border-paper/90 mix-blend-difference" aria-hidden="true" />
          <canvas ref={canvasEl} aria-label={t("editor", { side: sideName })} />
          {state.layers.length === 0 && (
            <p dir="auto" className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-xs font-bold text-paper mix-blend-difference">
              {t("empty")}
            </p>
          )}
        </div>
      </div>

      <p className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-center text-xs font-bold">
        <span aria-hidden="true">🛡️ </span>
        {t("checked")}
      </p>
    </div>
  );
}
