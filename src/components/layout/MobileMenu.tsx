"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/**
 * The header links for screens under 1024px, where the desktop list is hidden: a menu button that
 * opens a panel under the header. Closes on a link, Escape or a tap outside.
 */
export function MobileMenu() {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const close = () => setOpen(false);
  const item = "block rounded-2xl px-4 py-3 font-display text-xl font-semibold text-paper hover:bg-brand-blue-light";

  return (
    <div ref={root} className="lg:hidden">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? t("closeMenu") : t("menu")}
        className="grid size-10 place-items-center rounded-full border-2 border-ink bg-paper shadow-[3px_3px_0_#000]"
      >
        <span aria-hidden="true" className="relative block h-3.5 w-4.5">
          <span className={cn("absolute inset-x-0 top-0 h-0.5 rounded bg-ink transition-transform", open && "translate-y-1.5 rotate-45")} />
          <span className={cn("absolute inset-x-0 top-1.5 h-0.5 rounded bg-ink", open && "opacity-0")} />
          <span className={cn("absolute inset-x-0 top-3 h-0.5 rounded bg-ink transition-transform", open && "-translate-y-1.5 -rotate-45")} />
        </span>
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-y-[3px] border-ink bg-brand-blue px-4 pb-6 pt-3 shadow-[0_6px_0_#000]"
      >
        <ul className="mx-auto flex max-w-7xl flex-col gap-1">
          <li><Link href="/shop" onClick={close} className={item}>{t("shop")}</Link></li>
          <li><Link href="/shop?c=boys" onClick={close} className={item}>{t("boys")}</Link></li>
          <li><Link href="/shop?c=girls" onClick={close} className={item}>{t("girls")}</Link></li>
          <li><Link href="/shop?c=baby" onClick={close} className={item}>{t("baby")}</Link></li>
          <li><Link href="/account" onClick={close} className={item}>{t("account")}</Link></li>
          <li className="pt-3">
            <Link
              href="/studio"
              onClick={close}
              className="block rounded-full border-[3px] border-ink bg-brand-lime px-5 py-3 text-center font-display text-xl font-semibold text-ink shadow-sticker"
            >
              ✦ {t("studio")}
            </Link>
          </li>
        </ul>
      </div>
    </div>
  );
}
