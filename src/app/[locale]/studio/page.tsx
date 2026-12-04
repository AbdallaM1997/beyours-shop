import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StudioLoader } from "@/components/studio/StudioLoader";
import { aiConfigured } from "@/server/ai/client";
import { DAILY_LIMIT } from "@/server/ai/guard";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio" });
  return { title: `${t("title")} · BeYours` };
}

export default async function StudioPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const aiAvailable = aiConfigured() && !!process.env.SUPABASE_SECRET_KEY;
  return <StudioLoader aiAvailable={aiAvailable} limit={DAILY_LIMIT} />;
}
