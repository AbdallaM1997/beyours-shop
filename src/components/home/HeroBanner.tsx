import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Confetti } from "@/components/fun/Confetti";
import { Sticker } from "@/components/fun/Sticker";
import { cn } from "@/lib/cn";

/**
 * The Home banner: "Let them wear who they are", built from the designer's banner pieces in
 * public/brand/: the violet burst with lime rings and pixel hearts (hero-bg.webp), the kid in his
 * custom tee (hero-kid.png) and, on Arabic pages, the hand-set title lettering (hero-title-ar.png;
 * the words are in the heading for screen readers and search). The lead and the button are real
 * text in both languages. Motion: the burst slowly breathes and confetti drifts down it; the kid
 * rises in, bobs and now and then hops (squash and stretch), says "That's me!" in a speech bubble,
 * and hearts float up beside him; brand stickers dance round him (zapping bolt, blowing lips,
 * waving peace hand); the title pops in then jiggles like jelly; the button wiggles and sends out
 * a pulsing ring. Entrances only move (never fade), so the page still paints at once, and all
 * motion stops for prefers-reduced-motion.
 */
export function HeroBanner() {
  const t = useTranslations("home.banner");
  const tHome = useTranslations("home");
  const ar = useLocale() === "ar";
  const title = `${t("line1")} ${t("line2")}`;
  return (
    <section className="relative isolate overflow-hidden bg-brand-violet text-paper">
      <Image
        src="/brand/hero-bg.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        className="-z-10 animate-breathe object-cover motion-reduce:animate-none"
      />
      <Confetti />

      <div className="relative mx-auto grid max-w-7xl items-end gap-2 px-4 pt-8 md:min-h-[clamp(420px,46vw,640px)] md:grid-cols-[1.1fr_1fr] md:gap-6 md:px-12 md:pt-10">
        <div className="flex flex-col items-center gap-5 pb-2 text-center md:items-start md:self-center md:pb-6 md:text-start">
          <h1 className="animate-pop-word font-display font-bold leading-[1.1]">
            <span className="block animate-jelly [animation-delay:2s]">
            {ar ? (
              <>
                <span className="sr-only">{title}</span>
                <Image
                  src="/brand/hero-title-ar.png"
                  alt=""
                  aria-hidden="true"
                  width={985}
                  height={130}
                  priority
                  sizes="(min-width: 768px) 600px, 92vw"
                  className="h-auto w-[min(92vw,600px)] select-none"
                  draggable={false}
                />
              </>
            ) : (
              <span className="block text-balance text-[clamp(2.4rem,5.4vw,4.4rem)] [text-shadow:0.05em_0.07em_0_rgb(0_0_0/0.7)]">{title}</span>
            )}
            </span>
          </h1>

          <p className="max-w-xl animate-rise-in text-balance font-display text-lg font-semibold leading-relaxed [animation-delay:0.3s] md:text-2xl">
            {t.rich("lead", { b: (chunks) => <b className="font-extrabold">{chunks}</b> })}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 md:justify-start">
            <span className="relative animate-pop-word [animation-delay:0.5s]">
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-ring-pulse rounded-md border-[3px] border-brand-pink" />
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-ring-pulse rounded-md border-[3px] border-brand-lime [animation-delay:1.2s]" />
              <Link
                href={{ pathname: "/studio", query: { tab: "cartoon" } }}
                className="relative inline-block animate-wiggle rounded-md bg-brand-pink px-7 py-3 font-display text-xl font-bold shadow-sticker transition-transform duration-300 ease-bouncy [animation-delay:4s] [text-shadow:2px_2px_0_var(--color-ink)] hover:-translate-y-1 hover:shadow-[6px_6px_0_#000] md:px-9 md:text-2xl"
              >
                {t("cta")}
              </Link>
            </span>
            <Link href="/shop" className="font-extrabold underline decoration-brand-lime decoration-4 underline-offset-8 hover:text-brand-lime">
              {tHome("shopCta")} →
            </Link>
          </div>
        </div>

        {/* The kid, standing on the banner's bottom edge. */}
        <div className="relative mx-auto w-full max-w-[330px] animate-rise-in [animation-delay:0.1s] md:max-w-[500px]">
          <div className="animate-bob [animation-delay:1s]">
            <div className="origin-bottom animate-hop [animation-delay:3s]">
              <Image src="/brand/hero-kid.png" alt={t("kidAlt")} width={705} height={887} priority sizes="(min-width: 768px) 500px, 330px" className="h-auto w-full select-none" draggable={false} />
            </div>
          </div>

          {/* "That's me!" pops out by his head, then hides again. */}
          <span
            aria-hidden="true"
            className="absolute end-[-2%] top-[4%] z-10 origin-bottom-left animate-bubble rounded-2xl border-[3px] border-ink bg-paper px-3 py-1.5 font-display text-lg font-bold text-ink shadow-sticker rtl:origin-bottom-right md:end-[-6%] md:text-2xl [animation-delay:1.8s]"
          >
            {t("bubble")}
            <span className="absolute -bottom-[11px] start-4 size-4 rotate-45 border-b-[3px] border-e-[3px] border-ink bg-paper" />
          </span>

          {/* Hearts float up beside him, one after another. */}
          {[
            { at: "start-[2%] bottom-[44%]", delay: "0s" },
            { at: "end-[4%] bottom-[30%]", delay: "1.4s" },
            { at: "start-[10%] bottom-[30%]", delay: "2.8s" },
          ].map((h) => (
            <span
              key={h.at}
              aria-hidden="true"
              className={cn("pointer-events-none absolute z-10 animate-float-up text-3xl text-brand-pink [text-shadow:2px_2px_0_#000] md:text-4xl", h.at)}
              style={{ animationDelay: h.delay }}
            >
              ♥
            </span>
          ))}

          <Sticker kind="bolt" className="start-[-4%] top-[34%] w-9 animate-wiggle md:w-12" />
          <Sticker kind="lips" className="end-[-4%] top-[42%] w-14 animate-kiss [animation-delay:-1s] md:w-20" />
          <Sticker kind="peace" className="start-[-6%] bottom-[14%] w-16 origin-bottom animate-wave md:w-24" />
          <span aria-hidden="true" className="absolute start-[4%] top-[16%] animate-twinkle text-3xl text-brand-lime md:text-5xl">✦</span>
          <span aria-hidden="true" className="absolute end-[2%] top-[6%] animate-twinkle text-2xl text-brand-yellow [animation-delay:-1.2s] md:text-4xl">✦</span>
        </div>
      </div>
    </section>
  );
}
