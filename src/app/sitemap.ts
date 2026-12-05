import type { MetadataRoute } from "next";
import { siteBaseUrl, sitemapEntries } from "@/lib/seo";
import { listProducts } from "@/server/products";

// Rebuilt at most once an hour, so new products appear without a deploy.
export const revalidate = 3600;

/** /sitemap.xml: public pages and every product in the shop, in Arabic and English. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await listProducts();
  return sitemapEntries(siteBaseUrl(), products.map((p) => p.slug));
}
