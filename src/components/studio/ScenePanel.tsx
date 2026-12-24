"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { BACKDROPS, LIGHTS, type StudioScene } from "@/lib/studio-scene";

/** The 3D photo set: wall colour and light. Only for looking (and pictures); it never prints. */
export function ScenePanel({ scene, onChange }: { scene: StudioScene; onChange: (s: Partial<StudioScene>) => void }) {
  const t = useTranslations("studio.canvas.scene");
  return (
    <div id="studio-scene" role="group" aria-label={t("title")} className="flex w-full max-w-[620px] animate-pop-in flex-col gap-3 rounded-3xl border-2 border-ink bg-paper p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">{t("light")}</span>
        {LIGHTS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={scene.lighting === l}
            onClick={() => onChange({ lighting: l })}
            className={cn("rounded-full border-2 border-ink px-3 py-1 text-sm font-bold transition-transform duration-200 ease-bouncy active:scale-90", scene.lighting === l ? "bg-ink text-paper" : "bg-paper")}
          >
            {t(`lights.${l}`)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">{t("wall")}</span>
        {BACKDROPS.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-label={t(`walls.${b.id}`)}
            aria-pressed={scene.backdrop === b.id}
            onClick={() => onChange({ backdrop: b.id })}
            style={{ background: b.color }}
            className={cn("size-8 rounded-full border-2 border-ink transition-transform duration-300 ease-bouncy hover:scale-110", scene.backdrop === b.id && "scale-110 ring-2 ring-brand-pink ring-offset-2")}
          />
        ))}
      </div>
    </div>
  );
}
