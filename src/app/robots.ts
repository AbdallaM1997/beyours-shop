import type { MetadataRoute } from "next";
import { robotsRules, siteBaseUrl } from "@/lib/seo";

/** /robots.txt: search engines may read the shop but not staff, checkout or personal pages. */
export default function robots(): MetadataRoute.Robots {
  return robotsRules(siteBaseUrl());
}
