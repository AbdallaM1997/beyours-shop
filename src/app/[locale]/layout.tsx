import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { preload } from "react-dom";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { OG_LOCALE, SITE_NAME, siteBaseUrl } from "@/lib/seo";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/layout/Footer";
import "@fontsource/fredoka/600.css";
import "@fontsource/fredoka/700.css";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/700.css";
import "@fontsource/baloo-bhaijaan-2/600.css";
import "@fontsource/baloo-bhaijaan-2/700.css";
import "../globals.css";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Phone browsers tint their address bar to match the blue header (brand-blue in globals.css).
export const viewport: Viewport = { themeColor: "#2403b8" };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  // Defaults; storefront pages add their own canonical link and language alternates (pageMetadata).
  return {
    metadataBase: new URL(siteBaseUrl()),
    title: t("title"),
    description: t("description"),
    applicationName: SITE_NAME,
    openGraph: { type: "website", siteName: SITE_NAME, title: t("title"), description: t("description"), locale: OG_LOCALE[lang] },
    twitter: { card: "summary_large_image", title: t("title"), description: t("description") },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Arabic headings (titles are often the largest thing on screen) shouldn't wait for the CSS to
  // find their font. Same address as the @font-face in globals.css.
  if (locale === "ar") preload("/fonts/baloo-bhaijaan-2-arabic-700-normal.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <body className="antialiased">
        <NextIntlClientProvider>
          <Nav />
          {/* At least one screen tall, so the footer starts below the fold and never jumps while the cart or Studio loads in the browser. */}
          <main className="min-h-svh">{children}</main>
          <Footer />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
