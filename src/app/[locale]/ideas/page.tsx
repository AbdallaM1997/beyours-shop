import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FunHero, FunTitle } from "@/components/fun/FunHero";
import { IdeaMachine } from "@/components/fun/IdeaMachine";
import { StudioIdeaLink } from "@/components/fun/StudioIdeaLink";
import { ButtonLink } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: Locale }> };
type Source = { title: string; body: string; idea?: string };

/** Each idea card: an icon, its colour and tilt, and the Studio tab it opens when it has no ready idea. */
const SOURCE_LOOK = [
  { icon: "⚽", cls: "bg-brand-pink text-paper", tilt: "-rotate-1" },
  { icon: "🐱", cls: "bg-brand-yellow", tilt: "rotate-1" },
  { icon: "🚀", cls: "bg-brand-lime", tilt: "-rotate-1" },
  { icon: "🖍️", cls: "bg-brand-blue text-paper", tilt: "rotate-1", tab: "upload" },
  { icon: "📸", cls: "bg-paper", tilt: "-rotate-1", tab: "cartoon" },
  { icon: "👑", cls: "bg-brand-violet text-paper", tilt: "rotate-1" },
] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ideas" });
  return pageMetadata({ locale, path: "/ideas", title: `${t("title")} · BeYours`, description: t("lead") });
}

/** "How to get unique ideas": the idea machine, where good ideas come from, and tips for a print. */
export default async function IdeasPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("ideas");
  const sources = t.raw("sources") as Source[];
  const tips = t.raw("tips") as string[];
  const tryLink = "mt-auto inline-flex items-center gap-1 self-start rounded-full border-2 border-ink bg-paper px-4 py-1.5 font-display font-bold text-ink shadow-[3px_3px_0_#000] transition-transform duration-300 ease-bouncy hover:-translate-y-0.5";

  return (
    <>
      <FunHero title={t("title")} lead={t("lead")} />

      {/* The idea machine */}
      <section className="bg-mist px-4 py-16">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-10">
          <FunTitle>{t("machine.title")}</FunTitle>
          <IdeaMachine />
        </div>
      </section>

      {/* Where ideas come from */}
      <section className="mx-auto flex max-w-7xl flex-col items-center gap-10 px-4 py-16 md:px-16">
        <FunTitle>{t("sourcesTitle")}</FunTitle>
        <div className="grid w-full gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {sources.map((s, i) => {
            const look = SOURCE_LOOK[i];
            return (
              <article key={s.title} className={cn("group reveal sticker-hover flex flex-col gap-3 rounded-3xl border-[3px] border-ink p-6 shadow-sticker-lg", look.cls, look.tilt)}>
                <span aria-hidden="true" className="inline-block self-start text-5xl transition-transform duration-500 ease-bouncy group-hover:-rotate-12 group-hover:scale-125">
                  <span className="inline-block animate-float" style={{ animationDelay: `${-i * 0.7}s` }}>{look.icon}</span>
                </span>
                <h3 className="font-display text-2xl font-bold">{s.title}</h3>
                <p className="font-semibold opacity-90">{s.body}</p>
                {s.idea && <p className="rounded-2xl border-2 border-dashed border-current px-3 py-2 text-sm font-bold">“{s.idea}”</p>}
                {s.idea ? (
                  <StudioIdeaLink idea={s.idea} className={tryLink}>{t("try")} →</StudioIdeaLink>
                ) : (
                  <Link href={{ pathname: "/studio", query: { tab: "tab" in look ? look.tab : "imagine" } }} className={tryLink}>{t("try")} →</Link>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Tips */}
      <section className="relative overflow-hidden bg-brand-yellow px-4 py-16">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-10">
          <FunTitle>{t("tipsTitle")}</FunTitle>
          <ol className="grid w-full gap-6 md:grid-cols-3">
            {tips.map((tip, i) => (
              <li key={tip} className={cn("reveal sticker-hover relative rounded-3xl border-[3px] border-ink bg-paper p-6 pt-9 font-bold shadow-sticker-lg", i % 2 ? "rotate-1" : "-rotate-1")}>
                <span aria-hidden="true" className="absolute -top-5 start-5 grid size-11 animate-wiggle place-items-center rounded-full border-[3px] border-ink bg-brand-pink font-display text-xl text-paper" style={{ animationDelay: `${i * 0.6}s` }}>
                  {i + 1}
                </span>
                {tip}
              </li>
            ))}
          </ol>
          <p className="max-w-2xl text-center font-semibold">{t("note")}</p>
          <ButtonLink href="/studio">{t("cta")}</ButtonLink>
        </div>
      </section>
    </>
  );
}
