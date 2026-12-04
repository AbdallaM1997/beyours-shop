import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { signOut } from "@/server/auth-actions";
import { getUser } from "@/server/session";
import { listMyOrders } from "@/server/orders";
import { formatPrice } from "@/lib/price";
import type { Locale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account" });
  return { title: `${t("title")} · BeYours`, robots: { index: false } };
}

export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getUser();
  if (!user) {
    return redirect({ href: { pathname: "/login", query: { next: `/${locale}/account` } }, locale });
  }
  const [t, to, orders] = await Promise.all([getTranslations("account"), getTranslations("order"), listMyOrders()]);
  const num = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en", { useGrouping: false });
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium" });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 md:py-14">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-4xl font-bold md:text-5xl">{t("title")}</h1>
        <p className="text-muted">
          {t("signedInAs")} <b dir="ltr" className="text-ink">{user.email ?? user.phone}</b>
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-3xl border-[3px] border-ink bg-mist p-6">
        <h2 className="font-display text-2xl font-bold">{t("ordersTitle")}</h2>
        {orders.length === 0 ? (
          <p className="text-muted">{t("ordersEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/order/${o.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[3px] border-ink bg-paper p-4 hover:bg-brand-yellow"
                >
                  <span className="flex flex-col">
                    <b className="font-display text-lg">{t("orderNumber", { number: num.format(o.number) })}</b>
                    <span className="text-sm text-muted">{date.format(new Date(o.createdAt))} · {to(`statuses.${o.status}`)}</span>
                  </span>
                  <span className="font-bold">{formatPrice(o.total, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form action={signOut}>
        <input type="hidden" name="locale" value={locale} />
        <Button type="submit" variant="secondary">{t("signOut")}</Button>
      </form>
    </div>
  );
}
