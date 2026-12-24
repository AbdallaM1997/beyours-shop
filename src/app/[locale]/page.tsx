import type { Metadata } from "next";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HeroBanner } from "@/components/home/HeroBanner";
import { HowItWorks } from "@/components/home/HowItWorks";
import { ProductCard } from "@/components/ui/ProductCard";
import { formatPrice } from "@/lib/price";
import { pageMetadata } from "@/lib/seo";
import { getNewDrop } from "@/server/products";
import { colorToken, type CatalogProduct } from "@/lib/products";
import type { Locale } from "@/i18n/routing";

// Re-fetch the catalog at most every 5 minutes (ISR).
export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({ locale, path: "", title: t("title"), description: t("description") });
}

export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const products = await getNewDrop();
  return <Home products={products} />;
}

function Home({ products }: { products: CatalogProduct[] }) {
  const t = useTranslations("home");
  const tp = useTranslations("product");
  const locale = useLocale() as Locale;

  const categories = [
    { title: t("categories.boys"), sub: t("categories.ages414"), href: "/shop?c=boys", cls: "bg-brand-blue text-paper" },
    { title: t("categories.girls"), sub: t("categories.ages414"), href: "/shop?c=girls", cls: "bg-brand-pink text-paper" },
    { title: t("categories.baby"), sub: t("categories.ages24"), href: "/shop?c=baby", cls: "bg-brand-yellow" },
    { title: t("categories.custom"), sub: t("categories.studio"), href: "/studio", cls: "bg-brand-lime" },
  ];

  return (
    <>
      <HeroBanner />

      {/* Categories */}
      <section className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 pt-14 md:grid-cols-4 md:gap-6 md:px-16">
        {categories.map((c) => (
          <Link key={c.href} href={c.href} className={`reveal sticker-hover rounded-[22px] border-[3px] border-ink p-6 shadow-sticker-lg ${c.cls}`}>
            <span className="block font-display text-2xl font-bold md:text-3xl">{c.title}</span>
            <span className="font-bold">{c.sub} →</span>
          </Link>
        ))}
      </section>

      {/* New drop */}
      <section className="mx-auto max-w-7xl px-4 py-14 md:px-16">
        <div className="mb-7 flex items-center justify-between">
          <h2 className="font-display text-4xl font-bold">{t("newDrop")} <span aria-hidden="true" className="inline-block animate-wiggle">⚡</span></h2>
          <Link href="/shop" className="font-extrabold text-brand-pink">{t("viewAll")} →</Link>
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard
              key={p.slug}
              href={`/product/${p.slug}`}
              name={p.name[locale]}
              details={p.details[locale]}
              price={formatPrice(p.price, locale)}
              color={p.color}
              image={p.image}
              swatches={p.colors.map(colorToken)}
              badge={p.isNew ? tp("new") : undefined}
            />
          ))}
        </div>
      </section>

      {/* How custom works */}
      <HowItWorks />
    </>
  );
}
