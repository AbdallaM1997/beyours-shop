import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { getFreeShippingFrom, listShippingZones } from "@/server/products";
import { onlineMethodsAvailable } from "@/server/paymob";
import { getUser } from "@/server/session";
import type { Locale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: Locale }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "checkout" });
  return { title: `${t("title")} · BeYours`, robots: { index: false } };
}

export default async function CheckoutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, zones, user, freeShippingFrom] = await Promise.all([getTranslations("checkout"), listShippingZones(), getUser(), getFreeShippingFrom()]);
  const online = onlineMethodsAvailable();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-16 md:py-14">
      <h1 className="mb-8 font-display text-4xl font-bold md:text-5xl">{t("title")}</h1>
      <CheckoutForm
        zones={zones.map((z) => ({ id: z.id, name: z.governorate[locale], fee: z.fee }))}
        freeShippingFrom={freeShippingFrom}
        methods={{ cod: true, ...online }}
        defaultEmail={user?.email ?? ""}
        defaultPhone={user?.phone ? `+${user.phone.replace(/^\+/, "")}` : ""}
      />
    </div>
  );
}
