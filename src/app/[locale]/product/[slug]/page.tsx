import type { Metadata } from "next";
import { jsonLdScript, pageMetadata, productJsonLd, siteBaseUrl } from "@/lib/seo";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { ProductPurchase } from "@/components/product/ProductPurchase";
import { getProduct } from "@/server/products";
import type { Locale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: Locale; slug: string }> };

// Pages are rendered on first visit and refreshed at most every 5 minutes.
export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await getProduct(slug);
  if (!product) return {};
  const meta = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({
    locale,
    path: `/product/${encodeURIComponent(product.slug)}`,
    title: `${product.name[locale]} · BeYours`,
    // Without a written description: "Ages 2–14 · Bold tees for kids…".
    description: product.description[locale] || `${product.details[locale]} · ${meta("description")}`,
    images: product.images,
  });
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const product = await getProduct(slug);
  if (!product) notFound();
  const [t, nav] = await Promise.all([getTranslations("product"), getTranslations("nav")]);
  // Unisex tees show under both boys and girls, so their breadcrumb points at the whole shop.
  const section = product.category === "unisex" ? { href: "/shop", label: nav("shop") } : { href: `/shop?c=${product.category}`, label: nav(product.category) };

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 py-8 md:px-16 md:py-10">
        {/* Product facts for search results (price, stock, photos). */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(productJsonLd(product, locale, siteBaseUrl())) }} />
        <nav aria-label={t("breadcrumb")} className="mb-5 text-sm text-muted">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><Link href="/" className="hover:text-ink hover:underline">{t("home")}</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href={section.href} className="hover:text-ink hover:underline">{section.label}</Link></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-bold text-ink">{product.name[locale]}</li>
          </ol>
        </nav>
        <ProductPurchase product={product} />
      </div>

      {product.isCustomizable && (
        <section className="bg-brand-lime">
          <div className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-4 py-10 md:flex-row md:items-center md:justify-between md:px-16">
            <div>
              <h2 className="font-display text-2xl font-bold md:text-3xl">{t("designTitle")}</h2>
              <p>{t("designBody")}</p>
            </div>
            <ButtonLink href="/studio" variant="yellow" className="shrink-0">
              {t("designCta")} <span aria-hidden="true" className="inline-block rtl:-scale-x-100">→</span>
            </ButtonLink>
          </div>
        </section>
      )}
    </>
  );
}
