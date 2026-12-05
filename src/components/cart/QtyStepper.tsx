"use client";

import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";

/**
 * − qty + control. Clamps to 1..max. "buttons" (cart) has round buttons; "pill" (product page,
 * Figma frame 02) puts the three in one bordered pill.
 */
export function QtyStepper({ value, max, onChange, variant = "buttons" }: { value: number; max: number; onChange: (qty: number) => void; variant?: "buttons" | "pill" }) {
  const t = useTranslations("product");
  const locale = useLocale();
  const pill = variant === "pill";
  const btn = pill
    ? "grid size-9 place-items-center rounded-full font-display text-xl font-bold hover:bg-mist disabled:opacity-30"
    : "grid size-10 place-items-center rounded-full border-[3px] border-ink bg-paper font-display text-xl font-bold disabled:opacity-40";
  return (
    <div className={cn("inline-flex items-center", pill ? "gap-1 rounded-full border-[3px] border-ink bg-paper p-1" : "gap-3")}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label={t("decrease")}>
        −
      </button>
      <span className="min-w-6 text-center font-display text-xl font-bold" aria-live="polite">
        {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en").format(value)}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={t("increase")}>
        +
      </button>
    </div>
  );
}
