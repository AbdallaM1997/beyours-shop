"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { cart, useCart } from "@/components/cart/cart-store";
import { lineKey, lineTotal, toPriceLines } from "@/lib/cart";
import { deliveryFee, needsOnlinePayment, PAYMENT_METHODS, type PaymentMethod } from "@/lib/checkout";
import { cn } from "@/lib/cn";
import { cartSubtotal, formatPrice } from "@/lib/price";
import { sizeLabel } from "@/lib/products";
import { placeOrder } from "@/server/checkout";
import type { Locale } from "@/i18n/routing";

type Zone = { id: number; name: string; fee: number };
type Props = { zones: Zone[]; freeShippingFrom: number | null; methods: Record<PaymentMethod, boolean>; defaultEmail: string; defaultPhone: string };

const noop = () => () => {};
const input =
  "w-full rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-lg outline-none focus-visible:ring-4 focus-visible:ring-brand-yellow aria-[invalid=true]:border-brand-pink";

export function CheckoutForm({ zones, freeShippingFrom, methods, defaultEmail, defaultPhone }: Props) {
  const t = useTranslations("checkout");
  const tc = useTranslations("cart");
  const tp = useTranslations("product");
  const tl = useTranslations("legal");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const items = useCart();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  const [zoneId, setZoneId] = useState<number | "">("");
  const [chosen, setMethod] = useState<PaymentMethod>("cod");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!hydrated) return <div className="min-h-64" aria-busy="true" />;
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-5 rounded-3xl border-[3px] border-ink bg-mist p-10 text-center">
        <p className="font-display text-2xl font-semibold">{tc("empty")}</p>
        <ButtonLink href="/shop">{tc("emptyCta")}</ButtonLink>
      </div>
    );
  }

  const zone = zones.find((z) => z.id === zoneId);
  const subtotal = cartSubtotal(toPriceLines(items));
  const shippingFee = deliveryFee(subtotal, zone?.fee ?? 0, freeShippingFrom);
  const total = subtotal + shippingFee;
  // Custom prints are paid online; checkout on the server checks this again.
  const onlineOnly = needsOnlinePayment(items);
  const available = PAYMENT_METHODS.filter((m) => methods[m] && !(onlineOnly && m === "cod"));
  const method = available.includes(chosen) ? chosen : available[0];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !method) return;
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      const res = await placeOrder({
        name: get("name"),
        phone: get("phone"),
        email: get("email"),
        zoneId: get("zoneId"),
        city: get("city"),
        street: get("street"),
        building: get("building"),
        floor: get("floor"),
        apartment: get("apartment"),
        landmark: get("landmark"),
        notes: get("notes"),
        paymentMethod: method,
        locale,
        items: items.map((i) => ({ variantId: i.variantId, qty: i.qty, designId: i.designId })),
      });
      if (res.ok) {
        if (res.redirectUrl) {
          window.location.assign(res.redirectUrl);
          return;
        }
        router.push(`/order/${res.orderId}`);
        return;
      }
      if (res.error === "invalid") {
        setErrors(res.fields);
        setFormError(t("errors.checkFields"));
        document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      } else if (res.error === "outOfStock" || res.error === "unavailable") {
        const line = items.find((i) => i.variantId === res.variantId);
        if (res.error === "unavailable" && line) cart.remove(lineKey(line));
        setFormError(t(`errors.${res.error}`, { name: line?.name[locale] ?? "" }));
      } else {
        setFormError(t(`errors.${res.error === "paymentUnavailable" && onlineOnly ? "customPaymentUnavailable" : res.error}`));
      }
    } catch {
      setFormError(t("errors.generic"));
    }
    setBusy(false);
  }

  const field = (name: string, opts: { optional?: boolean; type?: string; autoComplete?: string; defaultValue?: string; dir?: string } = {}) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="font-extrabold">
        {t(`fields.${name}` as "fields.name")}
        {opts.optional && <span className="ms-1 text-sm font-bold text-muted">({t("optional")})</span>}
      </label>
      <input
        id={name}
        name={name}
        type={opts.type ?? "text"}
        autoComplete={opts.autoComplete}
        defaultValue={opts.defaultValue}
        dir={opts.dir}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        className={input}
      />
      {errors[name] && (
        <p id={`${name}-error`} className="text-sm font-bold text-brand-pink">
          {t(`fieldErrors.${errors[name]}` as "fieldErrors.invalid")}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <div className="flex flex-col gap-8">
        <fieldset className="flex flex-col gap-4 rounded-3xl border-[3px] border-ink bg-paper p-5 shadow-sticker md:p-6">
          <legend className="px-2 font-display text-2xl font-bold">{t("contact")}</legend>
          {field("name", { autoComplete: "name" })}
          {field("phone", { type: "tel", autoComplete: "tel", defaultValue: defaultPhone, dir: "ltr" })}
          {field("email", { type: "email", autoComplete: "email", defaultValue: defaultEmail, optional: method === "cod", dir: "ltr" })}
        </fieldset>

        <fieldset className="flex flex-col gap-4 rounded-3xl border-[3px] border-ink bg-paper p-5 shadow-sticker md:p-6">
          <legend className="px-2 font-display text-2xl font-bold">{t("address")}</legend>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="zoneId" className="font-extrabold">{t("fields.zoneId")}</label>
            <select
              id="zoneId"
              name="zoneId"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value ? Number(e.target.value) : "")}
              aria-invalid={!!errors.zoneId}
              className={input}
            >
              <option value="">{t("chooseZone")}</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name} · {formatPrice(z.fee, locale)}
                </option>
              ))}
            </select>
            {errors.zoneId && <p className="text-sm font-bold text-brand-pink">{t("fieldErrors.zone")}</p>}
          </div>
          {field("city", { autoComplete: "address-level2" })}
          {field("street", { autoComplete: "address-line1" })}
          <div className="grid grid-cols-3 gap-3">
            {field("building")}
            {field("floor", { optional: true })}
            {field("apartment", { optional: true })}
          </div>
          {field("landmark", { optional: true })}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="notes" className="font-extrabold">
              {t("fields.notes")}
              <span className="ms-1 text-sm font-bold text-muted">({t("optional")})</span>
            </label>
            <textarea id="notes" name="notes" rows={3} maxLength={500} className={input} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-3xl border-[3px] border-ink bg-paper p-5 shadow-sticker md:p-6">
          <legend className="px-2 font-display text-2xl font-bold">{t("payment")}</legend>
          {onlineOnly && <p className="rounded-2xl bg-brand-yellow px-4 py-3 font-bold">{t(method ? "customOnline" : "errors.customPaymentUnavailable")}</p>}
          {available.map((m) => (
              <label
                key={m}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-2xl border-[3px] border-ink p-4",
                  method === m ? "bg-brand-lime" : "bg-mist",
                )}
              >
                <input type="radio" name="paymentMethod" value={m} checked={method === m} onChange={() => setMethod(m)} className="mt-1 size-5 accent-brand-blue" />
                <span className="flex flex-col">
                  <span className="font-display text-lg font-semibold">{t(`methods.${m}.title`)}</span>
                  <span className="text-sm">{t(`methods.${m}.body`)}</span>
                </span>
              </label>
            ))}
        </fieldset>
      </div>

      <aside className="flex h-fit flex-col gap-4 rounded-3xl border-[3px] border-ink bg-brand-yellow p-6 shadow-sticker-lg lg:sticky lg:top-6">
        <h2 className="font-display text-2xl font-bold">{t("summary")}</h2>
        <ul className="flex flex-col gap-2">
          {items.map((i) => (
            <li key={lineKey(i)} className="flex justify-between gap-3 text-sm">
              <span>
                <span className="font-bold">{i.name[locale]}</span> × {i.qty.toLocaleString(locale === "ar" ? "ar-EG" : "en")}
                <br />
                {sizeLabel(i.size)[locale]} · {tp(`colors.${i.color}` as "colors.white")}
              </span>
              <span className="shrink-0 font-bold">{formatPrice(lineTotal(i), locale)}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1 border-t-2 border-ink pt-3">
          <div className="flex justify-between"><dt>{tc("subtotal")}</dt><dd>{formatPrice(subtotal, locale)}</dd></div>
          <div className="flex justify-between">
            <dt>{t("shipping")}</dt>
            <dd>{zone ? (shippingFee === 0 ? t("freeShipping") : formatPrice(shippingFee, locale)) : t("pickZone")}</dd>
          </div>
          <div className="flex justify-between font-display text-2xl font-bold"><dt>{t("total")}</dt><dd>{formatPrice(total, locale)}</dd></div>
        </dl>
        {freeShippingFrom !== null && subtotal < freeShippingFrom && (
          <p className="text-sm font-bold">{t("freeShippingHint", { amount: formatPrice(freeShippingFrom - subtotal, locale) })}</p>
        )}
        {formError && (
          <p role="alert" className="rounded-2xl border-[3px] border-ink bg-paper p-3 font-bold text-brand-pink">{formError}</p>
        )}
        <Button type="submit" disabled={busy || !method} className="w-full">
          {busy ? t("placing") : method === "cod" ? t("placeOrder") : t("payNow")}
        </Button>
        <p className="text-center text-sm">
          {tl.rich("checkoutAgree", {
            terms: (c) => <Link href="/terms" target="_blank" className="font-bold underline">{c}</Link>,
            privacy: (c) => <Link href="/privacy" target="_blank" className="font-bold underline">{c}</Link>,
          })}
        </p>
        <Link href="/cart" className="text-center font-bold underline">{t("backToCart")}</Link>
      </aside>
    </form>
  );
}
