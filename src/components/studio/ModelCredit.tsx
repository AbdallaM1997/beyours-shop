"use client";

import { useTranslations } from "next-intl";
import type { Garment } from "@/lib/garments";
import { GARMENT_MODELS } from "@/lib/tee-3d";

/** The 3D models' licence (CC BY 4.0) asks for this credit wherever the garment shows. */
export function ModelCredit({ garment = "tee", className }: { garment?: Garment; className?: string }) {
  const t = useTranslations("studio.canvas.three");
  const credit = GARMENT_MODELS[garment].credit;
  return (
    <p dir="auto" className={className ?? "text-center text-[11px] text-muted"}>
      {t.rich("credit", {
        model: (chunks) => (
          <a href={credit.url} target="_blank" rel="noopener noreferrer" className="underline">
            <bdi>{chunks}</bdi>
          </a>
        ),
        who: (chunks) => <bdi>{chunks}</bdi>,
        license: (chunks) => (
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline">
            {chunks}
          </a>
        ),
        title: credit.title,
        author: credit.author,
      })}
    </p>
  );
}
