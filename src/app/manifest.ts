import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import ar from "../../messages/ar.json";

// The manifest can't read the CSS theme, so these repeat brand tokens from globals.css.
const BLUE = "#2403b8";
const PAPER = "#ffffff";

/** "Add to home screen" on phones: name, colours and the bolt icon (made by scripts/make-icons.mjs). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BeYours",
    short_name: "BeYours",
    description: ar.meta.description,
    lang: routing.defaultLocale,
    dir: "rtl",
    start_url: `/${routing.defaultLocale}`,
    scope: "/",
    display: "standalone",
    background_color: PAPER,
    theme_color: BLUE,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
