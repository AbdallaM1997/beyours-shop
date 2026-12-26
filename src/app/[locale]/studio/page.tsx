import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/seo";
import { IDEA_TABS } from "@/lib/studio";
import { Studio } from "@/components/studio/Studio";
import { aiConfigured } from "@/server/ai/client";
import { dailyLimitFor } from "@/server/ai/guard";
import { isGarment } from "@/lib/garments";
import { getCustomOffers } from "@/server/custom-tee";
import { getDesignForEditing } from "@/server/designs";
import { getUser } from "@/server/session";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ design?: string | string[]; tab?: string | string[]; garment?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio" });
  return pageMetadata({ locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale, path: "/studio", title: `${t("title")} · BeYours`, description: t("subtitle") });
}

export default async function StudioPage({ params, searchParams }: Props) {
  const [{ locale }, { design, tab, garment }] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const designId = typeof design === "string" ? design : null;
  const [user, initial, offers] = await Promise.all([getUser(), designId ? getDesignForEditing(designId) : null, getCustomOffers()]);
  const aiAvailable = aiConfigured() && !!process.env.SUPABASE_SECRET_KEY;
  return (
    <Studio
      // A new editor for each design opened from a link.
      key={designId ?? "new"}
      aiAvailable={aiAvailable}
      limit={dailyLimitFor(!!user)}
      signedIn={!!user}
      initial={initial}
      loadFailed={!!designId && !initial}
      offers={offers}
      // `?garment=hoodie` starts a new design on a hoodie.
      startGarment={isGarment(garment) ? garment : undefined}
      // `?tab=upload|cartoon|imagine` opens that idea tab (the Home banner opens "Cartoon my photo").
      startTab={IDEA_TABS.find((x) => x === tab) ?? "imagine"}
    />
  );
}
