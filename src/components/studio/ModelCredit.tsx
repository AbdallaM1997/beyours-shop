"use client";

import { useTranslations } from "next-intl";
import { TEE_MODEL } from "@/lib/tee-3d";

/** The 3D tee model's licence (CC BY 4.0) asks for this credit wherever the tee shows. */
export function ModelCredit({ className }: { className?: string }) {
  const t = useTranslations("studio.canvas.three");
  return (
    <p dir="auto" className={className ?? "text-center text-[11px] text-muted"}>
      {t.rich("credit", {
        model: (chunks) => (
          <a href={TEE_MODEL.credit.url} target="_blank" rel="noopener noreferrer" className="underline">
            <bdi>{chunks}</bdi>
          </a>
        ),
        who: (chunks) => <bdi>{chunks}</bdi>,
        license: (chunks) => (
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline">
            {chunks}
          </a>
        ),
        title: TEE_MODEL.credit.title,
        author: TEE_MODEL.credit.author,
      })}
    </p>
  );
}
