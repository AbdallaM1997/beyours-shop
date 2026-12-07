"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { formatPrice } from "@/lib/price";
import type { SaveStep } from "./save";

export type Saved = { id: string; previewUrl: string; link: string };

/** Custom tees for the chosen colour and size. */
export type OrderOffer = {
  /** The owner has switched custom tees on and set a print price (and a sleeve price, if it prints on a sleeve). */
  onSale: boolean;
  /** On sale, but this design prints on a sleeve and sleeve prints have no price yet. */
  noSleeves: boolean;
  /** Tee plus print, for display (checkout prices it again). */
  price: number | null;
  soldOut: boolean;
  /** This saved design is already in the cart. */
  added: boolean;
};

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
  order: OrderOffer;
  onAddToCart: () => void;
};

/** "Save design" with progress, then the saved preview and a link to reopen it. */
export function SaveBox(p: Props) {
  const t = useTranslations("studio.save");
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const showSaved = p.saved && !p.dirty;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border-[3px] border-ink bg-paper p-4 shadow-sticker">
      <h3 className="font-display text-lg font-bold">{t("title")}</h3>

      {showSaved ? (
        <div className="flex animate-pop-in gap-3" role="status">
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

      {!p.order.onSale ? (
        <p className="rounded-xl bg-mist p-3 text-sm text-muted">{t(p.order.noSleeves ? "noSleeves" : "notOnSale")}</p>
      ) : p.order.added ? (
        <p role="status" className="flex animate-pop-in flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-lime p-3 text-sm font-bold">
          <span>✓ {t("added")}</span>
          <Link href="/cart" className="underline">
            {t("viewCart")}
          </Link>
        </p>
      ) : (
        <>
          <Button type="button" variant="yellow" disabled={p.empty || !!p.step || p.order.soldOut} onClick={p.onAddToCart} className="w-full">
            {t("addToCart", { price: formatPrice(p.order.price ?? 0, locale) })}
          </Button>
          {p.order.soldOut && !p.empty && <p className="text-sm text-muted">{t("soldOut")}</p>}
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
