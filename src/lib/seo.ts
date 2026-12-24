/**
 * Search and sharing: the site's public address, language alternates for each page, the sitemap
 * list, robots rules and product structured data (schema.org). Pure so it can be tested.
 */
import type { Metadata } from "next";
import { routing, type Locale } from "@/i18n/routing";
import type { Piasters } from "./price";
import type { ProductDetail } from "./products";

export const SITE_NAME = "BeYours";

/** Storefront pages worth finding in search (paths after the locale; "" is Home). */
export const PUBLIC_PATHS = ["", "/shop", "/studio", "/ideas", "/experience", "/about", "/size-guide", "/shipping", "/faq"] as const;

/** Never indexed: staff, APIs, sign-in and anything personal (carts, checkout, orders, accounts). */
export const PRIVATE_PATHS = ["/admin", "/api", "/auth", ...routing.locales.flatMap((l) => ["account", "cart", "checkout", "login", "order", "dev"].map((p) => `/${l}/${p}`))];

/**
 * The public address of the shop, without a trailing slash: NEXT_PUBLIC_SITE_URL, else the Vercel
 * production domain, else localhost for development.
 */
export function siteBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

/** Absolute URL of a storefront page in one language. */
export function localizedUrl(base: string, locale: Locale, path = ""): string {
  return `${base}/${locale}${path}`;
}

/** Canonical URL and hreflang alternates (Arabic is the default for x-default). */
export function alternatesFor(base: string, locale: Locale, path = "") {
  const languages: Record<string, string> = Object.fromEntries(routing.locales.map((l) => [l, localizedUrl(base, l, path)]));
  languages["x-default"] = localizedUrl(base, routing.defaultLocale, path);
  return { canonical: localizedUrl(base, locale, path), languages };
}

/** Open Graph locale codes. */
export const OG_LOCALE: Record<Locale, string> = { ar: "ar_EG", en: "en_US" };

export type SitemapEntry = { url: string; alternates: { languages: Record<string, string> }; changeFrequency: "daily" | "weekly" | "monthly"; priority: number };

/**
 * Every public page and product in both languages, each listing its other-language twin.
 * `extraPaths` are low-priority pages such as the privacy policy and terms once approved.
 */
export function sitemapEntries(base: string, productSlugs: string[], extraPaths: readonly string[] = []): SitemapEntry[] {
  const pages = [
    ...PUBLIC_PATHS.map((path) => ({ path, changeFrequency: path === "" || path === "/shop" ? ("daily" as const) : ("monthly" as const), priority: path === "" ? 1 : path === "/shop" ? 0.9 : 0.5 })),
    ...productSlugs.map((slug) => ({ path: `/product/${encodeURIComponent(slug)}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...extraPaths.map((path) => ({ path, changeFrequency: "monthly" as const, priority: 0.2 })),
  ];
  return pages.flatMap(({ path, changeFrequency, priority }) => {
    const { languages } = alternatesFor(base, routing.defaultLocale, path);
    return routing.locales.map((locale) => ({ url: localizedUrl(base, locale, path), alternates: { languages }, changeFrequency, priority }));
  });
}

/** Price as schema.org wants it: "450.00". */
export const schemaPrice = (amount: Piasters) => (amount / 100).toFixed(2);

/** schema.org Product for a product page, so search results can show the price and stock. */
export function productJsonLd(product: ProductDetail, locale: Locale, base: string) {
  const url = localizedUrl(base, locale, `/product/${encodeURIComponent(product.slug)}`);
  const inStock = product.variants.some((v) => v.stock > 0);
  const absolute = (src: string) => (/^https?:\/\//.test(src) ? src : `${base}${src.startsWith("/") ? "" : "/"}${src}`);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name[locale],
    description: product.description[locale] || product.details[locale] || undefined,
    sku: product.slug,
    url,
    image: product.images.length ? product.images.map(absolute) : undefined,
    brand: { "@type": "Brand", name: SITE_NAME },
    audience: { "@type": "PeopleAudience", suggestedMinAge: 2, suggestedMaxAge: 14 },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "EGP",
      price: schemaPrice(product.price),
      availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    },
  };
}

/** JSON for a <script type="application/ld+json">, safe against "</script>" inside product text. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * robots.txt rules: the storefront is open except private paths. Vercel preview deployments
 * (VERCEL_ENV other than "production") are closed so test copies never show up in search.
 */
export function robotsRules(base: string, env: Record<string, string | undefined> = process.env) {
  const preview = !!env.VERCEL_ENV && env.VERCEL_ENV !== "production";
  return {
    rules: preview ? [{ userAgent: "*", disallow: "/" }] : [{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS }],
    sitemap: preview ? undefined : `${base}/sitemap.xml`,
  };
}

/**
 * Metadata for a public storefront page: title, description, canonical + hreflang links, and the
 * Open Graph / X card. Without `images` the shared brand picture ([locale]/opengraph-image) is used.
 */
export function pageMetadata(opts: { locale: Locale; path: string; title: string; description?: string; images?: string[]; base?: string }): Metadata {
  const base = opts.base ?? siteBaseUrl();
  const alternates = alternatesFor(base, opts.locale, opts.path);
  // Next only attaches the [locale]/opengraph-image file to the Home page itself, so other pages name it.
  const images = opts.images?.length ? opts.images : [{ url: `/${opts.locale}/opengraph-image`, width: 1200, height: 630, alt: SITE_NAME }];
  return {
    title: opts.title,
    description: opts.description,
    alternates,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: opts.title,
      description: opts.description,
      url: alternates.canonical,
      locale: OG_LOCALE[opts.locale],
      alternateLocale: routing.locales.filter((l) => l !== opts.locale).map((l) => OG_LOCALE[l]),
      images,
    },
    twitter: { card: "summary_large_image", title: opts.title, description: opts.description, images },
  };
}
