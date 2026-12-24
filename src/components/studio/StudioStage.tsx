"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/price";
import type { Garment } from "@/lib/garments";
import { chestBox, STUDIO_VIEWS, viewLayout, type Pt, type StudioView, type ViewLayout } from "@/lib/tee-pattern";
import { hasWall, START_SCENE, type StudioScene } from "@/lib/studio-scene";
import { reducedMotion } from "@/components/motion/effects";
import type { EditorState, StudioEditor } from "./editor";
import { ModelCredit } from "./ModelCredit";
import { PlaceBar } from "./PlaceBar";
import { ScenePanel } from "./ScenePanel";

function Loading3D() {
  const t = useTranslations("studio.canvas.three");
  return (
    <p role="status" className={cn(BOX_START, "grid w-full animate-pulse place-items-center font-bold text-muted")}>
      {t("loading")}
    </p>
  );
}

// three.js is big: it loads only when someone opens the 3D view.
const Tee3D = dynamic(() => import("./Tee3D"), { ssr: false, loading: Loading3D });

/** The 3D box: a big picture on its own; shorter with the flat editor below, so both fit the screen. */
const BOX_BIG = "aspect-[400/420] sm:aspect-[620/560]";
const BOX_COMPACT = "h-[clamp(240px,40svh,440px)]";
/** Before the browser says how wide the screen is: the flat editor starts open on computers only. */
const BOX_START = "aspect-[400/420] sm:aspect-[620/560] lg:aspect-auto lg:h-[clamp(240px,40svh,440px)]";

type Props = {
  color: string;
  state: EditorState;
  onReady: (editor: StudioEditor) => void;
  onChange: (state: EditorState) => void;
};

const toolButton = "rounded-full px-3 py-1.5 text-sm font-bold transition-transform duration-200 ease-bouncy active:scale-90 disabled:opacity-40";

const points = (pts: readonly Pt[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

/** The ribbed bands (hem, cuffs) or the hood of a flat garment, with a few rib lines. */
function Trims({ l, kind, color }: { l: ViewLayout; kind: "band" | "hood"; color: string }) {
  return l.trims
    .filter((t) => t.kind === kind)
    .map((t, i) => <polygon key={`${kind}${i}`} points={points(t.outline)} fill={color} stroke="#000" strokeWidth={6} strokeLinejoin="round" />);
}

/**
 * The garment laid flat (front or back), drawn from the 3D garment so 2D, 3D and print agree: the
 * tee's sewing pattern, or the hoodie as seen from that side.
 */
function FlatTee({ garment, view, color }: { garment: Garment; view: StudioView; color: string }) {
  const l = viewLayout(garment, view);
  // The body first, so the sleeves' seams draw over it.
  const parts = [...l.parts].reverse();
  return (
    <svg viewBox={`0 0 ${l.width.toFixed(1)} ${l.height.toFixed(1)}`} className="w-full drop-shadow-[6px_6px_0_rgba(0,0,0,0.12)]" aria-hidden="true">
      <Trims l={l} kind="band" color={color} />
      {parts.map((p) => (
        <polygon key={p.part} points={points(p.outline)} fill={color} stroke="#000" strokeWidth={6} strokeLinejoin="round" />
      ))}
      {/* The collar rib along the neckline. */}
      {l.neck.length > 0 && <polyline points={points(l.neck)} fill="none" stroke="#000" strokeWidth={6} strokeLinejoin="round" />}
      {l.neck.length > 0 && <polyline points={points(l.neck.map((p) => ({ x: p.x, y: p.y + 14 })))} fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={3} strokeLinejoin="round" />}
    </svg>
  );
}

/** The hood lies over the garment (on the back, and round the neck in front): drawn over the editor. */
function FlatHood({ garment, view, color }: { garment: Garment; view: StudioView; color: string }) {
  const l = viewLayout(garment, view);
  if (!l.trims.some((t) => t.kind === "hood")) return null;
  return (
    <svg viewBox={`0 0 ${l.width.toFixed(1)} ${l.height.toFixed(1)}`} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
      <Trims l={l} kind="hood" color={color} />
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
function hintStyle(garment: Garment, view: StudioView) {
  const l = viewLayout(garment, view);
  const b = chestBox(garment, view);
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;
  return { left: pct(b.x, l.width), top: pct(b.y, l.height), width: pct(b.width, l.width), height: pct(b.height * 0.6, l.height) };
}

/**
 * The live 3D tee (frame 03b) is the main view, with the toolbar above it. Under it is the flat
 * editor: the garment laid flat, front and back side by side (one at a time on phones), so every
 * move shows on the 3D garment at once. The "2D flat view" button shows or hides it (open to start
 * with on computers); without it the 3D takes the whole stage. It stays mounted while hidden: it
 * draws the 3D garment's prints. There are no print-area boxes: layers go anywhere on the tee, sleeves included,
 * and anything off the tee is trimmed. Each side has its own canvas.
 */
export function StudioStage({ color, state, onReady, onChange }: Props) {
  const t = useTranslations("studio.canvas");
  const tStudio = useTranslations("studio");
  const locale = useLocale();
  const canvasEls = useRef<Partial<Record<StudioView, HTMLCanvasElement | null>>>({});
  const ghostEls = useRef<Partial<Record<StudioView, HTMLCanvasElement | null>>>({});
  const areaEls = useRef<Partial<Record<StudioView, HTMLDivElement | null>>>({});
  const stage = useRef<HTMLDivElement>(null);
  const editor = useRef<StudioEditor | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const [scene, setScene] = useState<StudioScene>(START_SCENE);
  const [sceneOpen, setSceneOpen] = useState(false);
  const [knitRun, setKnitRun] = useState(0);
  const camera = useRef<(() => Promise<Blob | null>) | null>(null);
  const [shooting, setShooting] = useState(false);
  // The flat (2D) editor under the 3D garment. Null until the browser says how wide the screen is.
  const [flatOpen, setFlatOpen] = useState<boolean | null>(null);
  useEffect(() => setFlatOpen(window.matchMedia("(min-width: 1024px)").matches), []);
  // three.js is big: the 3D tee loads once the editor is ready.
  const [show3d, setShow3d] = useState(false);
  const openFlat = useRef<HTMLButtonElement>(null);
  const getEditor = useCallback(() => editor.current, []);
  const onCamera = useCallback((take: (() => Promise<Blob | null>) | null) => void (camera.current = take), []);

  async function takePicture() {
    setShooting(true);
    try {
      const blob = await camera.current?.();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url, download: `beyours-${state.garment}.png` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setShooting(false);
    }
  }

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
      const ghosts = ghostEls.current;
      if (cancelled || STUDIO_VIEWS.some((v) => !els[v] || !ghosts[v])) return;
      ed = new StudioEditor(els as Record<StudioView, HTMLCanvasElement>, (s) => changeRef.current(s), ghosts as Record<StudioView, HTMLCanvasElement>);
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

  // A little flip when the other side opens.
  const firstSide = useRef(true);
  useEffect(() => {
    if (firstSide.current) {
      firstSide.current = false;
      return;
    }
    // Side by side on wider screens there is nothing to turn over.
    if (reducedMotion() || window.matchMedia("(min-width: 640px)").matches) return;
    stage.current?.animate(
      [
        { transform: "perspective(900px) rotateY(-70deg) scale(0.9)", opacity: 0.3 },
        { transform: "perspective(900px) rotateY(8deg) scale(1.02)", opacity: 1, offset: 0.7 },
        { transform: "none" },
      ],
      { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [state.view]);

  useEffect(() => {
    if (!ready) return;
    // One frame after the editor, so its first paint isn't held up.
    const id = window.requestAnimationFrame(() => setShow3d(true));
    return () => window.cancelAnimationFrame(id);
  }, [ready]);

  return (
    <div className="flex flex-col items-center gap-4" aria-busy={!ready}>
      <div role="toolbar" aria-label={t("toolbar")} className="flex flex-wrap items-center justify-center gap-1 rounded-3xl border-2 border-ink bg-paper p-1">
        <button
          ref={openFlat}
          type="button"
          aria-expanded={flatOpen ?? undefined}
          aria-controls="studio-flat"
          onClick={() => setFlatOpen((o) => !o)}
          className={cn(toolButton, flatOpen === null ? "bg-brand-lime text-ink lg:bg-ink lg:text-paper" : flatOpen ? "bg-ink text-paper" : "bg-brand-lime text-ink")}
        >
          <span aria-hidden="true">▦ </span>
          {t("flatOpen")}
        </button>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        <button type="button" className={toolButton} disabled={!state.canUndo} onClick={() => editor.current?.undo()}>
          <span aria-hidden="true">↶ </span>
          <span className="max-sm:sr-only">{t("undo")}</span>
        </button>
        <button type="button" className={toolButton} disabled={!state.canRedo} onClick={() => editor.current?.redo()}>
          <span aria-hidden="true">↷ </span>
          <span className="max-sm:sr-only">{t("redo")}</span>
        </button>
        <button
          type="button"
          className={cn(toolButton, (sceneOpen || hasWall(scene)) && "bg-brand-yellow")}
          aria-expanded={sceneOpen}
          aria-controls="studio-scene"
          onClick={() => setSceneOpen((o) => !o)}
        >
          <span aria-hidden="true">☀ </span>
          {t("scene.open")}
        </button>
        <button type="button" className={toolButton} disabled={!show3d} onClick={() => setKnitRun((n) => n + 1)}>
          <span aria-hidden="true">🧶 </span>
          {t("knit")}
        </button>
        <button type="button" className={toolButton} disabled={!show3d || shooting} onClick={() => void takePicture()}>
          <span aria-hidden="true">📷 </span>
          {t("picture")}
        </button>
      </div>

      {sceneOpen && <ScenePanel scene={scene} onChange={(change) => setScene((s) => ({ ...s, ...change }))} />}

      <div className="flex w-full max-w-[620px] flex-col items-center gap-3">
        <div className="relative w-full">
          {show3d ? (
            <Tee3D color={color} getEditor={getEditor} state={state} scene={scene} compact={!!flatOpen} boxClass={flatOpen ? BOX_COMPACT : BOX_BIG} knitRun={knitRun} onCamera={onCamera} />
          ) : (
            <div className={cn("w-full", flatOpen === null ? BOX_START : flatOpen ? BOX_COMPACT : BOX_BIG)} />
          )}
        </div>

        {/* The flat editor: always mounted (it draws the 3D garment's prints), under the 3D when open. */}
        <div
          id="studio-flat"
          role="region"
          aria-label={t("flatLabel")}
          className={cn(
            "w-full flex-col items-center gap-3 rounded-3xl border-[3px] border-ink bg-paper p-3 shadow-sticker",
            flatOpen === null ? "hidden lg:flex" : flatOpen ? "flex" : "hidden",
          )}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <div role="group" aria-label={t("sides")} className="flex flex-wrap gap-1.5">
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
            <button
              type="button"
              onClick={() => {
                setFlatOpen(false);
                openFlat.current?.focus();
              }}
              aria-label={t("flatClose")}
              className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper text-base font-extrabold shadow-[2px_2px_0_#000] active:scale-95"
            >
              ✕
            </button>
          </div>

          {/* The tee is a picture: never mirrored in Arabic. */}
          <div ref={stage} dir="ltr" className="grid w-full gap-3 sm:grid-cols-2">
            {STUDIO_VIEWS.map((v) => (
              <div key={v} className={cn("relative w-full self-start rounded-2xl transition-shadow", v === state.view ? "sm:ring-2 sm:ring-brand-pink sm:ring-offset-4" : "max-sm:hidden")}>
                <FlatTee garment={state.garment} view={v} color={color} />
                {/* Art that carries on onto this side from the other one (over a sleeve, round a side seam). */}
                <canvas ref={(el) => void (ghostEls.current[v] = el)} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
                <div ref={(el) => void (areaEls.current[v] = el)} className="absolute inset-0">
                  <canvas ref={(el) => void (canvasEls.current[v] = el)} aria-label={t("editor", { side: t(v) })} />
                </div>
                <FlatHood garment={state.garment} view={v} color={color} />
                {v === state.view && (!ready || state.layers.length === 0) && (
                  <p
                    dir="auto"
                    role={ready ? undefined : "status"}
                    className={cn("pointer-events-none absolute flex items-center justify-center text-center text-xs font-bold text-paper mix-blend-difference", !ready && "animate-pulse")}
                    style={hintStyle(state.garment, v)}
                  >
                    {ready ? t("empty") : tStudio("loading")}
                  </p>
                )}
              </div>
            ))}
            <span className="sr-only" aria-live="polite">
              {t("editing", { side: t(state.view) })}
            </span>
          </div>
          <p dir="auto" className="text-center text-xs font-bold text-muted">
            {t("flatHint")}
          </p>
        </div>

        <PlaceBar state={state} getEditor={getEditor} />
      </div>

      <p dir="auto" className="-mt-2 text-center text-xs font-bold text-muted">
        <span aria-hidden="true">✨ </span>
        {t("anywhere")}
      </p>

      <p className="rounded-full border-2 border-line bg-paper px-4 py-1.5 text-center text-xs font-bold">
        <span aria-hidden="true">🛡️ </span>
        {t("checked")}
      </p>

      <ModelCredit garment={state.garment} />
    </div>
  );
}
