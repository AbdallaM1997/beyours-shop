"use client";

import { useLocale, useTranslations } from "next-intl";
import { VIEW_SPOTS } from "@/lib/placements";
import type { EditorState, StudioEditor } from "./editor";

const chip = "rounded-full border-2 border-ink bg-paper px-3 py-1 text-sm font-bold transition-transform duration-200 ease-bouncy hover:-translate-y-0.5 active:scale-90";

/** For the selected layer: its printed size, one-tap places on this side, flip and copy. */
export function PlaceBar({ state, getEditor }: { state: EditorState; getEditor: () => StudioEditor | null }) {
  const t = useTranslations("studio.canvas.place");
  const locale = useLocale();
  const selected = state.layers.find((l) => l.id === state.selectedId);
  if (!selected) return null;
  const cm = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en", { maximumFractionDigits: 1 });
  return (
    <div role="group" aria-label={t("title")} className="flex w-full max-w-[620px] flex-col gap-2 rounded-3xl border-2 border-ink bg-paper p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">{t("title")}</p>
        {state.selectedCm && (
          <p className="rounded-full bg-brand-lime px-3 py-0.5 text-xs font-extrabold">
            {t("size", { width: cm.format(state.selectedCm.width), height: cm.format(state.selectedCm.height) })}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {VIEW_SPOTS[state.view].map((s) => (
          <button key={s} type="button" className={chip} onClick={() => getEditor()?.placeSelected(s)}>
            {t(`spots.${s}`)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 border-t-2 border-line pt-2">
        {selected.kind !== "text" && (
          <button type="button" className={chip} onClick={() => getEditor()?.flipSelected()}>
            <span aria-hidden="true">⇋ </span>
            {t("flip")}
          </button>
        )}
        <button type="button" className={chip} onClick={() => void getEditor()?.copySelected("same")}>
          <span aria-hidden="true">⧉ </span>
          {t("copy")}
        </button>
        <button type="button" className={chip} onClick={() => void getEditor()?.copySelected("other")}>
          <span aria-hidden="true">⤺ </span>
          {t(state.view === "front" ? "copyBack" : "copyFront")}
        </button>
      </div>
    </div>
  );
}
