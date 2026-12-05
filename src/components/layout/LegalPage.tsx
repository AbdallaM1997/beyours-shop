import { getLocale, getTranslations } from "next-intl/server";
import { LEGAL_DRAFT, LEGAL_UPDATED, type LegalSection } from "@/lib/legal";
import { InfoPage } from "./InfoPage";

/** Privacy policy / terms of sale: numbered sections from messages → legal.<doc>. */
export async function LegalPage({ doc }: { doc: "privacy" | "terms" }) {
  const [t, locale] = await Promise.all([getTranslations("legal"), getLocale()]);
  const sections = t.raw(`${doc}.sections`) as LegalSection[];
  // ar-EG for Arabic digits, like prices elsewhere in the shop.
  const intl = locale === "ar" ? "ar-EG" : "en";
  const updated = new Intl.DateTimeFormat(intl, { dateStyle: "long", timeZone: "Africa/Cairo" }).format(new Date(`${LEGAL_UPDATED}T12:00:00Z`));
  const number = new Intl.NumberFormat(intl);

  return (
    <InfoPage title={t(`${doc}.title`)} intro={t(`${doc}.intro`)}>
      <p className="-mt-4 text-sm font-bold text-muted">{t("updated", { date: updated })}</p>
      {LEGAL_DRAFT && (
        <p role="note" className="rounded-2xl border-[3px] border-ink bg-brand-yellow p-4 font-bold">
          {t("draftNote")}
        </p>
      )}
      <ol className="flex flex-col gap-7">
        {sections.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-2">
            <h2 className="font-display text-2xl font-bold">
              {number.format(i + 1)}. {s.title}
            </h2>
            {s.body.map((p) => (
              <p key={p} className="leading-relaxed">{p}</p>
            ))}
          </li>
        ))}
      </ol>
    </InfoPage>
  );
}
