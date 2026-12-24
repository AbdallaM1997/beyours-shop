import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FunHero, FunTitle } from "@/components/fun/FunHero";
import { Sticker } from "@/components/fun/Sticker";
import { ButtonLink } from "@/components/ui/Button";
import { TeeShape } from "@/components/ui/TeeShape";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: Locale }> };
type Step = { title: string; body: string; chip: string };
type Question = { q: string; a: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "experience" });
  return pageMetadata({ locale, path: "/experience", title: `${t("title")} · BeYours`, description: t("lead") });
}

/** A step's picture: a screenshot, or a little drawn scene for the steps that have none. */
function StepArt({ n, alt }: { n: number; alt: string }) {
  const frame = "relative aspect-[9/5] w-full overflow-hidden rounded-2xl border-[3px] border-ink";
  const shot = (src: string, w: number, h: number) => (
    <div className={cn(frame, "bg-brand-violet")}>
      <Image src={src} alt={alt} width={w} height={h} sizes="(min-width: 768px) 440px, 92vw" className="h-full w-full object-cover transition-transform duration-500 ease-bouncy group-hover:scale-110" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-gradient-to-r from-transparent via-paper/60 to-transparent" style={{ animationDelay: `${n * 1.1}s` }} />
    </div>
  );
  if (n === 1) return shot("/home/step-upload.webp", 900, 496);
  if (n === 2) return shot("/home/step-ai.webp", 900, 479);
  if (n === 5) return shot("/home/step-deliver.webp", 900, 584);
  if (n === 3)
    // The tee spinning round, like the Studio's 3D view.
    return (
      <div aria-hidden="true" className={cn(frame, "grid place-items-center bg-mist [perspective:600px]")}>
        <div className="relative w-28 animate-spin-y md:w-32 [transform-style:preserve-3d]">
          <TeeShape color="var(--color-brand-yellow)" className="w-full" />
          <span className="absolute inset-x-0 top-[38%] text-center font-display text-lg font-bold text-brand-pink [text-shadow:1px_1px_0_#000]">★ 3D ★</span>
        </div>
        <span className="absolute bottom-3 start-4 animate-twinkle text-2xl text-brand-pink">✦</span>
        <span className="absolute end-5 top-3 animate-twinkle text-xl text-brand-lime [animation-delay:-1s]">✦</span>
      </div>
    );
  // n === 4: a magnifying glass looking over the design.
  return (
    <div aria-hidden="true" className={cn(frame, "grid place-items-center bg-brand-lime")}>
      <TeeShape color="var(--color-paper)" className="w-28 md:w-32" />
      <span className="absolute start-[38%] top-[22%] animate-scan text-5xl md:text-6xl">🔍</span>
      <span className="absolute end-5 top-4 grid size-10 animate-pop-in place-items-center rounded-full border-[3px] border-ink bg-paper text-xl [animation-delay:1s]">✓</span>
    </div>
  );
}

/** "See a real experience": the five steps from idea to front door, the happy result, and mums' questions. */
export default async function ExperiencePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tb] = await Promise.all([getTranslations("experience"), getTranslations("home.banner")]);
  const steps = t.raw("steps") as Step[];
  const alts = t.raw("stepAlt") as string[];
  const mums = t.raw("mums") as Question[];
  const colors = ["bg-brand-pink text-paper", "bg-brand-yellow", "bg-brand-lime", "bg-brand-blue text-paper", "bg-brand-violet text-paper"];

  return (
    <>
      <FunHero title={t("title")} lead={t("lead")} />

      {/* The journey */}
      <section className="mx-auto max-w-5xl px-4 py-16">
        <ol className="relative flex flex-col gap-12">
          {/* The dotted road joining the steps. */}
          <span aria-hidden="true" className="absolute inset-y-6 start-6 border-s-4 border-dashed border-ink/25 md:start-1/2 md:-ms-0.5" />
          {steps.map((s, i) => (
            <li key={s.title} className="group relative grid items-center gap-5 ps-16 md:grid-cols-2 md:gap-12 md:ps-0">
              <span
                aria-hidden="true"
                className={cn("absolute start-0 top-0 z-10 grid size-12 animate-wiggle place-items-center rounded-full border-[3px] border-ink font-display text-2xl font-bold shadow-sticker md:start-1/2 md:top-1/2 md:-ms-6 md:-mt-6", colors[i])}
                style={{ animationDelay: `${i * 0.5}s` }}
              >
                {i + 1}
              </span>
              <div className={cn("reveal", i % 2 === 1 && "md:order-2")}>
                <StepArt n={i + 1} alt={alts[i] ?? ""} />
              </div>
              <div className={cn("reveal sticker-hover flex flex-col items-start gap-2 rounded-3xl border-[3px] border-ink bg-paper p-6 shadow-sticker-lg", i % 2 ? "-rotate-1" : "rotate-1")}>
                <span className={cn("rounded-full border-2 border-ink px-3 py-0.5 text-sm font-bold", colors[i])}>{s.chip}</span>
                <h2 className="font-display text-2xl font-bold">{s.title}</h2>
                <p className="text-muted">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* The result */}
      <section className="relative isolate overflow-hidden bg-brand-violet px-4 pt-14 text-paper">
        <Image src="/brand/hero-bg.webp" alt="" fill sizes="100vw" className="-z-10 animate-breathe object-cover motion-reduce:animate-none" />
        <div className="mx-auto grid max-w-5xl items-end gap-6 md:grid-cols-2">
          <div className="reveal flex flex-col items-center gap-3 pb-6 text-center md:items-start md:pb-20 md:text-start">
            <h2 className="font-display text-5xl font-bold [text-shadow:0.05em_0.07em_0_rgb(0_0_0/0.7)]">{t("resultTitle")}</h2>
            <p className="animate-jelly font-display text-3xl font-bold text-brand-lime [text-shadow:2px_2px_0_#000]">{t("resultBody")}</p>
          </div>
          <div className="relative mx-auto w-full max-w-[340px]">
            <div className="origin-bottom animate-hop">
              <Image src="/brand/hero-kid.png" alt={tb("kidAlt")} width={705} height={887} sizes="340px" className="h-auto w-full" />
            </div>
            <span aria-hidden="true" className="absolute end-[-4%] top-[4%] z-10 origin-bottom-left animate-bubble rounded-2xl border-[3px] border-ink bg-paper px-3 py-1.5 font-display text-xl font-bold text-ink shadow-sticker rtl:origin-bottom-right">
              {tb("bubble")}
            </span>
            <Sticker kind="lips" className="start-[-6%] top-[38%] w-16 animate-kiss" />
            {[0, 1.3, 2.6].map((d, i) => (
              <span key={d} aria-hidden="true" className={cn("absolute z-10 animate-float-up text-3xl text-brand-pink [text-shadow:2px_2px_0_#000]", ["end-[6%] bottom-[34%]", "start-[4%] bottom-[22%]", "end-[18%] bottom-[18%]"][i])} style={{ animationDelay: `${d}s` }}>
                ♥
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* What mums ask */}
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-8 px-4 py-16">
        <FunTitle>{t("mumsTitle")}</FunTitle>
        <div className="flex w-full flex-col gap-4">
          {mums.map((m) => (
            <details key={m.q} className="reveal group rounded-3xl border-[3px] border-ink bg-paper shadow-sticker open:bg-mist">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-display text-lg font-semibold">
                {m.q}
                <span aria-hidden="true" className="text-2xl text-brand-pink transition-transform duration-300 ease-bouncy group-open:rotate-45">+</span>
              </summary>
              <p className="px-5 pb-5">{m.a}</p>
            </details>
          ))}
        </div>
        <ButtonLink href="/studio">{t("cta")}</ButtonLink>
      </section>
    </>
  );
}

