import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ButtonLink } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { OrderAfterCheckout } from "@/components/order/OrderAfterCheckout";
import { formatPrice } from "@/lib/price";
import { sizeLabel } from "@/lib/products";
import { cache } from "react";
import { getOrderById as loadOrder } from "@/server/orders";

// Metadata and the page share one database read per request.
const getOrderById = cache(loadOrder);
import type { Locale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: Locale; id: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const [t, order] = await Promise.all([getTranslations({ locale, namespace: "order" }), getOrderById(id)]);
  const title = order ? t("title", { number: String(order.number) }) : t("notFound");
  return { title: `${title} · BeYours`, robots: { index: false } };
}

export default async function OrderPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, tp, order] = await Promise.all([getTranslations("order"), getTranslations("product"), getOrderById(id)]);

  if (!order) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-4 py-16 text-center">
        <p className="font-display text-2xl font-semibold">{t("notFound")}</p>
        <ButtonLink href="/shop">{t("keepShopping")}</ButtonLink>
      </div>
    );
  }

  const online = order.paymentMethod !== "cod";
  const waiting = online && order.paymentStatus === "pending" && order.status !== "cancelled";
  const failed = online && order.paymentStatus === "failed";
  const clearCart = !online || order.paymentStatus === "paid";
  const num = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en", { useGrouping: false });
  const a = order.address;
  const addressLine = [a.street, a.building, a.floor, a.apartment, a.city, a.governorate[locale]].filter(Boolean).join(locale === "ar" ? "، " : ", ");

  const refunded = online && order.paymentStatus === "refunded";
  const banner = failed
    ? { cls: "bg-paper", text: t("failed") }
    : refunded
      ? { cls: "bg-mist", text: t("refunded") }
    : waiting
      ? { cls: "bg-brand-yellow", text: t("confirming") }
      : online
        ? { cls: "bg-brand-lime", text: t("paid") }
        : { cls: "bg-brand-lime", text: t("thanksCod") };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 md:py-14">
      <OrderAfterCheckout clearCart={clearCart} waiting={waiting} />
      <header className="flex flex-col gap-2">
        {!failed && <p className="font-display text-xl font-semibold text-brand-pink">{t("thanks")}</p>}
        <h1 className="font-display text-4xl font-bold md:text-5xl">{t("title", { number: num.format(order.number) })}</h1>
      </header>

      <p role="status" className={`rounded-3xl border-[3px] border-ink p-5 font-bold shadow-sticker ${banner.cls}`}>
        {banner.text}
      </p>
      {failed && <ButtonLink href="/cart" className="self-start">{t("tryAgain")}</ButtonLink>}

      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border-[3px] border-ink bg-mist p-4">
          <dt className="text-sm font-bold text-muted">{t("status")}</dt>
          <dd className="font-display text-lg font-semibold">{t(`statuses.${order.status}`)}</dd>
        </div>
        <div className="rounded-2xl border-[3px] border-ink bg-mist p-4">
          <dt className="text-sm font-bold text-muted">{t("payment")}</dt>
          <dd className="font-display text-lg font-semibold">
            {t(`methods.${order.paymentMethod}`)}
            {online && <Badge className="ms-2 align-middle">{t(`paymentStatuses.${order.paymentStatus}`)}</Badge>}
          </dd>
        </div>
      </dl>

      <section className="flex flex-col gap-3 rounded-3xl border-[3px] border-ink bg-paper p-5 shadow-sticker">
        <h2 className="font-display text-2xl font-bold">{t("items")}</h2>
        <ul className="flex flex-col gap-2">
          {order.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-3">
              <span>
                <b>{i.name[locale]}</b> × {num.format(i.qty)}
                <span className="block text-sm text-muted">
                  {sizeLabel(i.size)[locale]} · {tp(`colors.${i.color}` as "colors.white")}
                </span>
                {i.designId && <span className="block text-sm text-muted">{t("withDesign", { print: formatPrice(i.customPrint, locale) })}</span>}
                {i.designStatus && i.designStatus !== "draft" && order.status !== "cancelled" && (
                  <span className={`block text-sm font-bold ${i.designStatus === "approved" ? "text-brand-blue" : "text-ink"}`}>
                    {t(`designStatus.${i.designStatus}`)}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-bold">{formatPrice((i.unitPrice + i.customPrint) * i.qty, locale)}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1 border-t-2 border-ink pt-3">
          <div className="flex justify-between"><dt>{t("subtotal")}</dt><dd>{formatPrice(order.subtotal, locale)}</dd></div>
          <div className="flex justify-between"><dt>{t("shipping")}</dt><dd>{formatPrice(order.shippingFee, locale)}</dd></div>
          <div className="flex justify-between font-display text-2xl font-bold"><dt>{t("total")}</dt><dd>{formatPrice(order.total, locale)}</dd></div>
        </dl>
      </section>

      <section className="flex flex-col gap-1 rounded-3xl border-[3px] border-ink bg-mist p-5">
        <h2 className="font-display text-xl font-bold">{t("deliverTo")}</h2>
        <p className="font-bold">{order.customerName}</p>
        <p dir="ltr" className="text-start">{order.phone}</p>
        <p>{addressLine}</p>
      </section>

      <ButtonLink href="/shop" variant="secondary" className="self-start">{t("keepShopping")}</ButtonLink>
    </div>
  );
}
