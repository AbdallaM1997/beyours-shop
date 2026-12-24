import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Confetti } from "@/components/fun/Confetti";
import { FunHero, FunTitle } from "@/components/fun/FunHero";
import { Sticker } from "@/components/fun/Sticker";
import { ButtonLink } from "@/components/ui/Button";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: Locale }> };
type PromiseItem = { title: string; body: string };

/** Each promise card's icon and colour, in the order of `about.promises`. */
const PROMISE_LOOK = [
  { icon: "🐪", cls: "bg-brand-pink text-paper" },
  { icon: "💡", cls: "bg-brand-yellow" },
  { icon: "👀", cls: "bg-brand-lime" },
  { icon: "🔒", cls: "bg-brand-blue text-paper" },
  { icon: "💵", cls: "bg-paper" },
  { icon: "📏", cls: "bg-brand-violet text-paper" },
];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about" });
  return pageMetadata({ locale, path: "/about", title: `${t("title")} · BeYours`, description: t("lead") });
}

/** "About us": who BeYours is, the story behind the name, and what we promise mums. */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tb] = await Promise.all([getTranslations("about"), getTranslations("home.banner")]);
  const story = t.raw("story") as string[];
  const promises = t.raw("promises") as PromiseItem[];

  return (
    <>
      <FunHero title={t("title")} lead={t("lead")} />

      {/* The story */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-[1fr_1.1fr] md:px-16">
        <div className="reveal relative mx-auto w-full max-w-[320px]">
          <div className="absolute inset-[6%] -z-10 rotate-6 rounded-[32px] border-[3px] border-ink bg-brand-yellow shadow-sticker-lg" />
          <div className="absolute inset-[6%] -z-10 -rotate-3 rounded-[32px] border-[3px] border-ink bg-brand-pink" />
          <div className="animate-bob">
            <Image src="/brand/hero-kid.png" alt={tb("kidAlt")} width={705} height={887} sizes="320px" className="h-auto w-full" />
          </div>
          <Sticker kind="bolt" className="-end-2 top-[10%] w-10 animate-wiggle" />
          <Sticker kind="peace" className="-start-6 bottom-[12%] w-20 origin-bottom animate-wave" />
        </div>
        <div className="reveal flex flex-col gap-4">
          <FunTitle className="items-start text-start">{t("storyTitle")}</FunTitle>
          {story.map((p) => (
            <p key={p} className="text-lg leading-relaxed">{p}</p>
          ))}
          <p dir="ltr" className="self-start font-display text-4xl font-bold text-brand-blue">
            Be<span className="inline-block animate-jelly text-brand-pink">Yours</span>
            <span aria-hidden="true" className="ms-2 inline-block animate-twinkle text-brand-yellow">✦</span>
          </p>
        </div>
      </section>

      {/* Our promise */}
      <section className="bg-mist px-4 py-16">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-10 md:px-12">
          <FunTitle>{t("promiseTitle")}</FunTitle>
          <div className="grid w-full gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {promises.map((p, i) => (
              <article key={p.title} className={cn("group reveal sticker-hover flex flex-col gap-2 rounded-3xl border-[3px] border-ink p-6 shadow-sticker-lg", PROMISE_LOOK[i].cls, i % 2 ? "rotate-1" : "-rotate-1")}>
                <span aria-hidden="true" className="inline-block self-start text-5xl transition-transform duration-500 ease-bouncy group-hover:rotate-12 group-hover:scale-125">
                  <span className="inline-block animate-float" style={{ animationDelay: `${-i * 0.6}s` }}>{PROMISE_LOOK[i].icon}</span>
                </span>
                <h3 className="font-display text-2xl font-bold">{p.title}</h3>
                <p className="font-semibold opacity-90">{p.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Call to action */}
      <section className="relative isolate overflow-hidden bg-brand-pink px-4 py-16 text-paper">
        <Confetti />
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
          <h2 className="reveal animate-jelly font-display text-4xl font-bold text-balance [text-shadow:0.05em_0.07em_0_rgb(0_0_0/0.7)] md:text-5xl">{t("ctaTitle")}</h2>
          <div className="flex flex-wrap justify-center gap-4">
            <ButtonLink href="/studio" variant="yellow">{t("ctaStudio")}</ButtonLink>
            <ButtonLink href="/shop" variant="secondary">{t("ctaShop")}</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
