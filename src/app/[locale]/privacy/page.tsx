import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalPage } from "@/components/layout/LegalPage";
import { LEGAL_DRAFT } from "@/lib/legal";
import { pageMetadata } from "@/lib/seo";
import type { Locale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  const meta = pageMetadata({ locale, path: "/privacy", title: `${t("privacy.title")} · BeYours`, description: t("privacy.intro") });
  // Drafts stay out of search until the wording is approved.
  return LEGAL_DRAFT ? { ...meta, robots: { index: false, follow: true } } : meta;
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPage doc="privacy" />;
}
