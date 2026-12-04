"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { SaveStep } from "./save";

export type Saved = { id: string; previewUrl: string; link: string };

type Props = {
  empty: boolean;
  lowRes: boolean;
  /** The design changed since the last save (or was never saved). */
  dirty: boolean;
  step: SaveStep | null;
  saved: Saved | null;
  error: string | null;
  signedIn: boolean;
  onSave: () => void;
};

/** "Save design" with progress, then the saved preview and a link to reopen it. */
export function SaveBox(p: Props) {
  const t = useTranslations("studio.save");
  const [copied, setCopied] = useState(false);
  const showSaved = p.saved && !p.dirty;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border-[3px] border-ink bg-paper p-4 shadow-sticker">
      <h3 className="font-display text-lg font-bold">{t("title")}</h3>

      {showSaved ? (
        <div className="flex gap-3" role="status">
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the saved design */}
          <img src={p.saved!.previewUrl} alt={t("previewAlt")} className="size-24 shrink-0 rounded-xl border-2 border-ink object-cover" />
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <b className="text-base">✓ {t("saved")}</b>
            <span className="text-muted">{t("savedHint")}</span>
            {p.signedIn && <span className="text-muted">{t("savedAccount")}</span>}
            <button
              type="button"
              className="self-start font-bold text-brand-blue underline"
              onClick={async () => {
                await navigator.clipboard?.writeText(p.saved!.link).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? t("copied") : t("copyLink")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <Button type="button" variant="primary" disabled={p.empty || !!p.step} onClick={p.onSave} className="w-full">
            {p.step ? t(p.step) : t("button")}
          </Button>
          {p.empty && <p className="text-sm text-muted">{t("empty")}</p>}
          {!p.empty && p.lowRes && !p.step && <p className="text-sm text-muted">{t("lowRes")}</p>}
        </>
      )}

      {p.error && (
        <p role="alert" className="rounded-xl bg-brand-pink/10 p-2 text-sm font-bold text-brand-pink">
          {p.error}
        </p>
      )}
    </section>
  );
}
