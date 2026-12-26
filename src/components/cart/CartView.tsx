"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Link } from "@/i18n/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { TeeShape } from "@/components/ui/TeeShape";
import { needsOnlinePayment } from "@/lib/checkout";
import { lineKey, lineTotal, MAX_QTY_PER_LINE, toPriceLines } from "@/lib/cart";
import { cartSubtotal, formatPrice } from "@/lib/price";
import { colorToken, sizeLabel } from "@/lib/products";
import type { Locale } from "@/i18n/routing";
import { reducedMotion } from "@/components/motion/effects";
import { cart, useCart } from "./cart-store";
import { QtyStepper } from "./QtyStepper";

const noop = () => () => {};

/** The line tumbles away before it leaves the cart. */
function removeLine(el: HTMLElement | null, key: string) {
  if (!el || reducedMotion()) return cart.remove(key);
  el.style.pointerEvents = "none";
  el.animate(
    [
      { transform: "none", opacity: 1 },
      { transform: "translateY(-8px) rotate(-2deg) scale(1.02)", opacity: 1, offset: 0.3 },
      { transform: "translateY(40px) rotate(8deg) scale(0.6)", opacity: 0 },
    ],
    { duration: 380, easing: "ease-in", fill: "forwards" },
  ).finished.then(() => cart.remove(key), () => cart.remove(key));
}

export function CartView() {
  const t = useTranslations("cart");
  const tp = useTranslations("product");
  const locale = useLocale() as Locale;
  const items = useCart();
  // The cart lives in localStorage, so render nothing cart-specific until hydrated.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  if (!hydrated) return <div className="min-h-64" aria-busy="true" />;

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-5 rounded-3xl border-[3px] border-ink bg-mist p-10 text-center">
        <TeeShape color="var(--color-paper)" className="w-32 animate-sway" />
        <p className="font-display text-2xl font-semibold">{t("empty")}</p>
        <ButtonLink href="/shop">{t("emptyCta")}</ButtonLink>
      </div>
    );
  }

  const subtotal = cartSubtotal(toPriceLines(items));

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <ul className="flex flex-col gap-4">
        {items.map((i, n) => {
          // Custom tees link back to their design in the Studio.
          const href = i.designId ? { pathname: "/studio" as const, query: { design: i.designId } } : `/product/${i.slug}`;
          return (
            <li
              key={lineKey(i)}
              className="flex animate-pop-in gap-4 rounded-3xl border-[3px] border-ink bg-paper p-4 shadow-sticker"
              style={{ animationDelay: `${Math.min(n, 6) * 70}ms` }}
            >
              <Link href={href} className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-mist">
                {i.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local preview of the customer's design
                  <img src={i.preview} alt="" className="size-full object-cover" />
                ) : (
                  <TeeShape color={colorToken(i.color)} className="absolute inset-[12%]" />
                )}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <Link href={href} className="font-display text-lg font-semibold">{i.name[locale]}</Link>
                  <span key={lineTotal(i)} className="shrink-0 animate-pop-in font-display text-lg font-bold text-brand-pink">{formatPrice(lineTotal(i), locale)}</span>
                </div>
                <p className="text-sm text-muted">
                  {t("size")}: {sizeLabel(i.size)[locale]} · {t("color")}: {tp(`colors.${i.color}` as "colors.white")}
                </p>
                {i.designId && (
                  <p className="text-sm text-muted">
                    {t("withDesign", { print: formatPrice(i.customPrint ?? 0, locale) })}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                  <QtyStepper value={i.qty} max={Math.min(MAX_QTY_PER_LINE, i.maxQty)} onChange={(q) => cart.setQty(lineKey(i), q)} />
                  <button type="button" onClick={(e) => removeLine(e.currentTarget.closest("li"), lineKey(i))} className="font-bold text-muted underline">
                    {t("remove")}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <aside className="flex h-fit animate-rise flex-col gap-4 rounded-3xl border-[3px] border-ink bg-brand-yellow p-6 shadow-sticker-lg">
        <div className="flex items-center justify-between font-display text-2xl font-bold">
          <span>{t("subtotal")}</span>
          <span key={subtotal} className="animate-pop-in">{formatPrice(subtotal, locale)}</span>
        </div>
        <p className="text-sm">{t("shippingNote")}</p>
        {needsOnlinePayment(items) && <p className="text-sm font-bold">{t("customOnline")}</p>}
        <ButtonLink href="/checkout" className="w-full">{t("checkout")}</ButtonLink>
        <Link href="/shop" className="text-center font-bold underline">{t("continue")}</Link>
      </aside>
    </div>
  );
}
