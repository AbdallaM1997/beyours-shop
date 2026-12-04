import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoginForm } from "@/components/auth/LoginForm";
import { ButtonLink } from "@/components/ui/Button";
import { safeNextPath } from "@/lib/auth";
import { isPhoneLoginEnabled, isSupabaseConfigured } from "@/lib/supabase/config";
import type { Locale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string; error?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "login" });
  return { title: `${t("title")} · BeYours`, robots: { index: false } };
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next, error } = await searchParams;
  const t = await getTranslations("login");

  return (
    <div className="mx-auto flex max-w-md flex-col gap-8 px-4 py-10 md:py-14">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-4xl font-bold md:text-5xl">{t("title")}</h1>
        <p className="text-lg text-muted">{t("subtitle")}</p>
      </header>

      {error === "link" && (
        <p role="alert" className="rounded-2xl border-2 border-ink bg-brand-yellow px-4 py-3 font-bold">{t("linkError")}</p>
      )}

      {isSupabaseConfigured() ? (
        <LoginForm next={safeNextPath(next, `/${locale}/account`)} phoneEnabled={isPhoneLoginEnabled()} />
      ) : (
        <p className="rounded-2xl border-2 border-line bg-mist px-4 py-3 font-bold text-muted">{t("notConfigured")}</p>
      )}

      <section className="flex flex-col items-start gap-3 rounded-3xl border-[3px] border-ink bg-mist p-6">
        <h2 className="font-display text-xl font-bold">{t("guestTitle")}</h2>
        <p>{t("guestBody")}</p>
        <ButtonLink href="/cart" variant="secondary">{t("guestCta")}</ButtonLink>
      </section>
    </div>
  );
}
