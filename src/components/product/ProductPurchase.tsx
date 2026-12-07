"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { cart } from "@/components/cart/cart-store";
import { burst, flyToCart } from "@/components/motion/effects";
import { QtyStepper } from "@/components/cart/QtyStepper";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { TeeShape } from "@/components/ui/TeeShape";
import { cn } from "@/lib/cn";
import { MAX_QTY_PER_LINE } from "@/lib/cart";
import { formatPrice } from "@/lib/price";
import { colorToken, findVariant, sizeLabel, type ProductDetail } from "@/lib/products";
import type { Locale } from "@/i18n/routing";

export function ProductPurchase({ product }: { product: ProductDetail }) {
  const t = useTranslations("product");
  const locale = useLocale() as Locale;
  const defaultColor = product.colors.find((c) => colorToken(c) === product.color) ?? product.colors[0] ?? "white";

  const [color, setColor] = useState(defaultColor);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const picture = useRef<HTMLDivElement>(null);
  const photo = product.images[photoIndex] ?? null;

  const variant = size ? findVariant(product.variants, size, color) : undefined;
  const stockOf = (s: string) => findVariant(product.variants, s, color)?.stock ?? 0;
  const maxQty = Math.min(MAX_QTY_PER_LINE, variant?.stock ?? MAX_QTY_PER_LINE);

  function pickColor(c: string) {
    setColor(c);
    setAdded(false);
    // Keep the size only if it's still in stock in the new colour.
    if (size && (findVariant(product.variants, size, c)?.stock ?? 0) < 1) setSize(null);
  }

  function addToCart(e: React.MouseEvent<HTMLButtonElement>) {
    if (!variant || variant.stock < 1) return;
    burst(e.currentTarget, { count: 12, distance: 70 });
    void flyToCart(picture.current);
    cart.add({
      variantId: variant.id,
      slug: product.slug,
      name: product.name,
      size: variant.size,
      color: variant.color,
      unitPrice: product.price,
      qty: Math.min(qty, maxQty),
      maxQty: variant.stock,
    });
    setAdded(true);
  }

  return (
    <div className="grid gap-8 md:grid-cols-2 md:gap-14">
      <div className="flex flex-col gap-3">
        <div ref={picture} className="relative aspect-square overflow-hidden rounded-3xl border-[3px] border-ink bg-mist">
          {product.isNew && <Badge className="absolute start-4 top-4 z-10 text-base">{t("new")}</Badge>}
          {photo ? (
            <Image
              key={photo}
              src={photo}
              alt={t("photoOf", { name: product.name[locale], n: photoIndex + 1, total: product.images.length })}
              fill
              priority
              sizes="(min-width: 768px) 50vw, 100vw"
              className="animate-rise object-cover"
            />
          ) : (
            <>
              <div key={color} className="absolute inset-[12%] animate-pop-in">
                <TeeShape color={colorToken(color)} className="size-full animate-sway" />
              </div>
              <Image src="/brand/bolt.png" alt="" width={70} height={118} className="absolute left-1/2 top-[36%] w-[16%] -translate-x-1/2 animate-float" />
            </>
          )}
        </div>
        {product.images.length > 1 && (
          <div className="grid grid-cols-4 gap-3">
            {product.images.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setPhotoIndex(i)}
                aria-pressed={i === photoIndex}
                aria-label={t("showPhoto", { n: i + 1 })}
                className={cn(
                  "relative aspect-square overflow-hidden rounded-2xl border-[3px] bg-mist",
                  i === photoIndex ? "border-brand-pink" : "border-line hover:border-ink",
                )}
              >
                <Image src={src} alt="" fill sizes="(min-width: 768px) 140px, 25vw" className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl font-bold md:text-5xl">{product.name[locale]}</h1>
          <p className="font-display text-3xl font-bold text-brand-pink">{formatPrice(product.price, locale)}</p>
          {product.description[locale] && <p className="text-lg text-muted">{product.description[locale]}</p>}
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 font-extrabold">
            {t("color")}: {t(`colors.${color}` as "colors.white")}
          </legend>
          <div className="flex flex-wrap gap-3">
            {product.colors.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => pickColor(c)}
                aria-pressed={c === color}
                aria-label={t(`colors.${c}` as "colors.white")}
                className={cn(
                  "size-11 rounded-full border-[3px] border-ink transition-transform duration-300 ease-bouncy",
                  c === color ? "scale-110 shadow-sticker ring-2 ring-brand-pink ring-offset-2" : "hover:-rotate-12 hover:scale-110",
                )}
                style={{ background: colorToken(c) }}
              />
            ))}
          </div>
        </fieldset>

        <div role="group" aria-labelledby="size-label" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span id="size-label" className="font-extrabold">{t("size")}</span>
            <Link href="/size-guide" className="text-sm font-bold text-brand-pink hover:underline">
              {t("sizeGuide")} <span aria-hidden="true" className="inline-block rtl:-scale-x-100">→</span>
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {product.sizes.map((s) => {
              const out = stockOf(s) < 1;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={out}
                  onClick={() => {
                    setSize(s);
                    setAdded(false);
                  }}
                  aria-pressed={s === size}
                  className={cn(
                    "min-h-10 rounded-xl border-2 border-ink px-3.5 font-display text-sm font-semibold transition-transform duration-300 ease-bouncy",
                    s === size ? "-rotate-3 scale-110 bg-ink text-paper" : "bg-paper hover:-translate-y-0.5 hover:bg-mist",
                    out && "cursor-not-allowed border-line bg-paper text-muted line-through hover:bg-paper",
                  )}
                >
                  {sizeLabel(s)[locale]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label={t("qty")}>
              <QtyStepper variant="pill" value={Math.min(qty, maxQty)} max={maxQty} onChange={setQty} />
            </div>
            <Button onClick={addToCart} disabled={!variant || variant.stock < 1} className="min-w-0 flex-1 px-5 text-base">
              {!size
                ? t("chooseSize")
                : variant && variant.stock > 0
                  ? t("addToCartTotal", { price: formatPrice(product.price * Math.min(qty, maxQty), locale) })
                  : t("outOfStock")}
            </Button>
          </div>
          {added && (
            <p role="status" className="flex animate-pop-in items-center justify-between rounded-2xl border-2 border-ink bg-brand-lime px-4 py-3 font-bold">
              <span><span aria-hidden="true" className="me-1.5 inline-block animate-twinkle">🎉</span>{t("added")}</span>
              <Link href="/cart" className="underline">{t("viewCart")}</Link>
            </p>
          )}
          {product.isCustomizable && (
            <ButtonLink href="/studio" variant="secondary" className="self-start px-5 py-2.5 text-base">
              ✦ {t("customize")}
            </ButtonLink>
          )}
        </div>

        <ul className="flex flex-col gap-2 rounded-2xl bg-mist p-4 text-sm font-bold">
          <li className="flex items-center gap-2.5"><span aria-hidden="true">🚚</span>{t("perkDelivery")}</li>
          <li className="flex items-center gap-2.5"><span aria-hidden="true">💵</span>{t("perkPay")}</li>
          <li>
            <Link href="/shipping" className="flex items-center gap-2.5 hover:underline"><span aria-hidden="true">🔄</span>{t("perkReturns")}</Link>
          </li>
        </ul>
      </div>
    </div>
  );
}
