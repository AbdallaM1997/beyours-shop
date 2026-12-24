"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { cn } from "@/lib/cn";
import { GARMENTS, type Garment } from "@/lib/garments";
import { AGE_SIZES, colorToken, sizeLabel, TEE_COLORS, type TeeColor } from "@/lib/products";
import { STICKERS, TEXT_COLORS } from "@/lib/studio";
import { fontStack, STUDIO_FONTS } from "@/lib/studio-fonts";
import type { EditorState, Layer } from "./editor";
import { loadAllStudioFonts } from "./fonts";

type Props = {
  garment: Garment;
  onGarment: (g: Garment) => void;
  color: TeeColor;
  size: string;
  state: EditorState;
  onColor: (c: TeeColor) => void;
  onSize: (s: string) => void;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, dir: "up" | "down") => void;
  onAddText: () => void;
  onAddSticker: (id: (typeof STICKERS)[number]["id"]) => void;
  onPhoto: (file: File) => void;
  onText: (text: string, done: boolean) => void;
  onTextColor: (color: string) => void;
  onTextFont: (fontId: string) => void;
  onRemoveBackground: (id: string) => void;
  /** Removing a photo's background: busy, and why it didn't work. */
  cutting: boolean;
  cutError: "none" | null;
};

const pill = "rounded-full border-2 px-3 py-1 text-sm font-bold transition-transform duration-200 ease-bouncy hover:-translate-y-0.5 active:scale-90";
const iconButton = "flex size-7 items-center justify-center rounded-full text-sm hover:bg-mist disabled:opacity-30";

/** Little drawings for the garment buttons. */
function GarmentIcon({ garment }: { garment: Garment }) {
  return (
    <svg viewBox="0 0 28 24" className="h-4 w-5 shrink-0" aria-hidden="true">
      {garment === "tee" ? (
        <path d="M9 3l2-1q3 3 6 0l2 1 7 4-3 5-3-1.5V22H9V10.5L6 12 3 7z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      ) : garment === "sweatshirt" ? (
        <>
          <path d="M9 3l2-1q3 2.5 6 0l2 1 5 4 2 12h-3.5L20 10v10H8V10l-2.5 9H2L4 7z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8 20h12M2.5 18.5h3M22.5 18.5h3" stroke="currentColor" strokeWidth="1.5" />
        </>
      ) : (
        <>
          <path d="M9 5l2-1q3 2 6 0l2 1 5 4 2 12h-3.5L20 12v10H8V12l-2.5 9H2L4 9z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M10.5 5Q10 1 14 1t3.5 4q-1.5 3-3.5 3t-3.5-3z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function TeePanel(p: Props) {
  const t = useTranslations("studio.tee");
  const tc = useTranslations("product.colors");
  const side = useTranslations("studio.canvas")(p.state.view);
  const locale = useLocale() as "en" | "ar";
  const [stickers, setStickers] = useState(false);
  const photoId = useId();
  const textId = useId();
  const selected = p.state.layers.find((l) => l.id === p.state.selectedId);

  return (
    <div className="flex flex-col gap-5">
      <h2 className="font-display text-2xl font-bold">{t(`title.${p.garment}`)}</h2>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">{t("garment")}</legend>
        <div className="flex flex-wrap gap-2">
          {GARMENTS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={p.garment === g}
              onClick={() => p.onGarment(g)}
              className={cn(pill, "inline-flex items-center gap-1.5", p.garment === g ? "border-ink bg-ink text-paper" : "border-line bg-paper")}
            >
              <GarmentIcon garment={g} />
              {t(`garments.${g}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">
          {t("color")} <span className="font-normal">{tc(p.color)}</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {TEE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={tc(c)}
              aria-pressed={p.color === c}
              onClick={() => p.onColor(c)}
              style={{ background: colorToken(c) }}
              className={cn("size-8 rounded-full border-2 border-ink transition-transform duration-300 ease-bouncy hover:-rotate-12 hover:scale-110", p.color === c && "scale-110 ring-2 ring-brand-pink ring-offset-2")}
            />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">
          {t("size")} <span className="font-normal">{sizeLabel(p.size)[locale]}</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {AGE_SIZES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={p.size === s}
              onClick={() => p.onSize(s)}
              className={cn(pill, p.size === s ? "border-ink bg-ink text-paper" : "border-line bg-paper")}
            >
              {sizeLabel(s)[locale]}
            </button>
          ))}
        </div>
      </fieldset>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-bold">
          {t("layers")} <span className="font-normal text-muted">· {side}</span>
        </h3>
        {p.state.layers.length === 0 ? (
          <p className="text-sm text-muted">{t("noLayers", { side })}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {p.state.layers.map((l, i) => (
              <LayerRow key={l.id} layer={l} first={i === 0} last={i === p.state.layers.length - 1} selected={l.id === p.state.selectedId} {...p} />
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" className={cn(pill, "border-ink bg-paper")} onClick={p.onAddText}>
            {t("addText")}
          </button>
          <button type="button" aria-expanded={stickers} className={cn(pill, "border-ink bg-paper")} onClick={() => setStickers((v) => !v)}>
            {t("addSticker")}
          </button>
          <label htmlFor={photoId} className={cn(pill, "cursor-pointer border-ink bg-paper")}>
            {t("addPhoto")}
          </label>
          <input
            id={photoId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) p.onPhoto(file);
              e.target.value = "";
            }}
          />
        </div>

        {stickers && (
          <div role="group" aria-label={t("stickers")} className="flex gap-2">
            {STICKERS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  p.onAddSticker(s.id);
                  setStickers(false);
                }}
                className="flex size-16 animate-pop-in items-center justify-center rounded-2xl border-2 border-line bg-mist p-2 transition-transform duration-300 ease-bouncy hover:-rotate-6 hover:scale-110 hover:border-ink"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- small brand sticker */}
                <img src={s.src} alt={t(`sticker.${s.id}`)} className="max-h-full max-w-full" />
              </button>
            ))}
          </div>
        )}
      </section>

      {selected?.kind === "text" && (
        <section className="flex flex-col gap-2 rounded-2xl bg-mist p-3">
          <label htmlFor={textId} className="text-sm font-bold">
            {t("editText")}
          </label>
          <input
            id={textId}
            key={selected.id}
            defaultValue={selected.text}
            maxLength={40}
            onChange={(e) => p.onText(e.target.value, false)}
            onBlur={(e) => p.onText(e.target.value, true)}
            className="rounded-full border-2 border-ink bg-paper px-4 py-2"
          />
          <FontPicker current={selected.font} onPick={p.onTextFont} />
          <div role="group" aria-label={t("textColor")} className="flex gap-2">
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`${t("textColor")} ${c}`}
                onClick={() => p.onTextColor(c)}
                style={{ background: c }}
                className="size-7 rounded-full border-2 border-ink"
              />
            ))}
          </div>
        </section>
      )}

      {selected?.kind === "photo" && (
        <section className="flex flex-col items-start gap-2 rounded-2xl bg-mist p-3">
          <p className="text-sm font-bold">{t("photoTools")}</p>
          {selected.cutOut ? (
            <p className="text-sm font-bold">✓ {t("bgRemoved")}</p>
          ) : (
            <button
              type="button"
              disabled={p.cutting}
              aria-busy={p.cutting}
              onClick={() => p.onRemoveBackground(selected.id)}
              className={cn(pill, "border-ink bg-brand-yellow shadow-[2px_2px_0_#000] disabled:opacity-60")}
            >
              <span aria-hidden="true">✂️ </span>
              {p.cutting ? t("removingBg") : t("removeBg")}
            </button>
          )}
          {p.cutError ? (
            <p role="alert" className="text-sm font-bold text-brand-pink">
              {t("bgNone")}
            </p>
          ) : (
            !selected.cutOut && <p className="text-xs text-muted">{t("removeBgHint")}</p>
          )}
        </section>
      )}
    </div>
  );
}

/** Fonts for the selected text, each written in itself. Arabic-ready fonts carry a little "ع". */
function FontPicker({ current, onPick }: { current?: string; onPick: (fontId: string) => void }) {
  const t = useTranslations("studio.tee");
  // The fonts load when the picker opens, so each button can show itself.
  useEffect(() => void loadAllStudioFonts(), []);
  return (
    <div role="group" aria-label={t("font")} className="flex flex-col gap-1.5">
      <span className="text-sm font-bold">{t("font")}</span>
      <div className="flex flex-wrap gap-1.5">
        {STUDIO_FONTS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={current === f.id}
            aria-label={f.arabic ? `${f.family} · ${t("fontArabic")}` : f.family}
            onClick={() => onPick(f.id)}
            className={cn(
              "flex items-center gap-1 rounded-full border-2 px-3 py-1 text-base leading-tight transition-transform duration-200 ease-bouncy hover:-translate-y-0.5 active:scale-90",
              current === f.id ? "border-ink bg-ink text-paper" : "border-line bg-paper",
            )}
          >
            {/* The name in its own font: a picture of the font, never mirrored. */}
            <span dir="ltr" style={{ fontFamily: fontStack(f), fontWeight: f.weight }}>
              {f.family}
            </span>
            {f.arabic && (
              <span aria-hidden="true" className={cn("rounded-full px-1 text-xs font-bold", current === f.id ? "bg-paper text-ink" : "bg-brand-lime")} style={{ fontFamily: fontStack(f) }}>
                ع
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function LayerRow({ layer, first, last, selected, onSelect, onToggle, onRemove, onMove }: Props & { layer: Layer; first: boolean; last: boolean; selected: boolean }) {
  const t = useTranslations("studio.tee");
  const name = layer.kind === "text" ? t("layerText", { text: layer.text?.trim() ?? "" }) : layer.name;
  const icon = { ai: "✦", text: "T", sticker: "★", photo: "▣" }[layer.kind];
  return (
    <li className={cn("flex animate-pop-in items-center gap-1 rounded-2xl border-2 bg-paper ps-3 pe-1 transition-transform", selected ? "scale-[1.02] border-ink shadow-[3px_3px_0_var(--color-brand-lime)]" : "border-line")}>
      <button type="button" onClick={() => onSelect(layer.id)} className={cn("flex min-w-0 flex-1 flex-col py-1.5 text-start text-sm", !layer.visible && "opacity-50")}>
        <span className="truncate font-bold">
          <span aria-hidden="true">{icon} </span>
          {name}
        </span>
        {layer.lowRes && <span className="text-xs font-bold text-brand-pink">{t("lowRes")}</span>}
      </button>
      <button type="button" className={iconButton} aria-label={t("moveUp", { name })} disabled={first} onClick={() => onMove(layer.id, "up")}>
        ↑
      </button>
      <button type="button" className={iconButton} aria-label={t("moveDown", { name })} disabled={last} onClick={() => onMove(layer.id, "down")}>
        ↓
      </button>
      <button type="button" className={iconButton} aria-label={t(layer.visible ? "hide" : "show", { name })} onClick={() => onToggle(layer.id)}>
        <span aria-hidden="true">{layer.visible ? "👁" : "◌"}</span>
      </button>
      <button type="button" className={iconButton} aria-label={t("remove", { name })} onClick={() => onRemove(layer.id)}>
        ✕
      </button>
    </li>
  );
}
