"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { TeeShape } from "@/components/ui/TeeShape";

/**
 * Shown while the editor code downloads (Fabric is large). It's rendered on the server, so the
 * page's title shows straight away instead of only an empty tee.
 */
function StudioLoading() {
  const t = useTranslations("studio");
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-mist px-4 py-10 text-center" aria-busy="true">
      <div className="flex flex-col gap-1">
        <p className="font-display text-3xl font-bold">{t("title")}</p>
        <p className="text-sm text-muted">{t("subtitle")}</p>
      </div>
      <TeeShape color="var(--color-brand-blue)" className="w-48 animate-pulse" />
      <p role="status" className="font-bold text-muted">{t("loading")}</p>
    </div>
  );
}

/** Fabric.js needs the browser, so the Studio is loaded on the client only. */
export const StudioLoader = dynamic(() => import("./Studio").then((m) => m.Studio), {
  ssr: false,
  loading: StudioLoading,
});
