import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Sticker } from "@/components/fun/Sticker";
import { cn } from "@/lib/cn";

// Stickers and sparkles use physical sides (left / right): the pictures are the same in both
// languages, with their titles on the left, so the stickers stay on the right in Arabic too.

/** A twinkling four-point star. */
function Sparkle({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={cn("pointer-events-none absolute z-10 animate-twinkle", className)}>
      ✦
    </span>
  );
}

/** Little hearts that float up out of the delivered box, one after another. */
function Hearts() {
  return (
    <>
      {[
        { at: "start-[30%]", delay: "0s", size: "text-2xl" },
        { at: "start-[48%]", delay: "1s", size: "text-3xl" },
        { at: "start-[64%]", delay: "2s", size: "text-xl" },
      ].map((h) => (
        <span
          key={h.at}
          aria-hidden="true"
          className={cn("pointer-events-none absolute bottom-[28%] z-10 animate-float-up text-brand-pink [text-shadow:2px_2px_0_#000]", h.at, h.size)}
          style={{ animationDelay: h.delay }}
        >
          ♥
        </span>
      ))}
    </>
  );
}

type Step = { n: number; img: string; w: number; h: number; extras: ReactNode; frame?: string };

const STEPS: Step[] = [
  {
    n: 1,
    img: "/home/step-upload.webp",
    w: 900,
    h: 496,
    frame: "[animation-delay:0s]",
    extras: (
      <>
        <Sticker kind="peace" className="-right-4 -top-7 w-20 origin-bottom animate-wave md:w-24" />
        <Sparkle className="-left-2 top-1/3 text-2xl text-brand-pink [animation-delay:-0.8s]" />
      </>
    ),
  },
  {
    n: 2,
    img: "/home/step-ai.webp",
    w: 900,
    h: 479,
    frame: "[animation-delay:-1.5s]",
    extras: (
      <>
        <Sticker kind="bolt" className="-right-3 -top-8 w-10 animate-wiggle md:w-12" />
        <Sparkle className="right-[18%] top-[12%] text-2xl text-brand-yellow" />
        <Sparkle className="right-[40%] top-[60%] text-xl text-brand-lime [animation-delay:-1s]" />
        <Sparkle className="-left-2 bottom-4 text-2xl text-brand-pink [animation-delay:-1.8s]" />
      </>
    ),
  },
  {
    n: 3,
    img: "/home/step-deliver.webp",
    w: 900,
    h: 584,
    frame: "[animation-delay:-3s]",
    extras: (
      <>
        <Sticker kind="lips" className="-right-4 -top-6 w-16 animate-kiss md:w-20" />
        <Hearts />
      </>
    ),
  },
];

/**
 * "Your kid's idea → a real tee": three sticker cards, each with a picture of the step
 * (public/home/step-*.webp). The pictures float gently out of step with each other and a shine
 * sweeps across them now and then; each has a brand sticker that moves (a waving peace hand, a
 * zapping bolt, blowing lips) and the last one's box knocks at the door while hearts float out.
 * On hover a card tilts and its picture zooms in. All of it stops for prefers-reduced-motion.
 */
export function HowItWorks() {
  const t = useTranslations("home");
  return (
    <section className="overflow-hidden bg-brand-yellow">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-10 px-4 py-16 md:px-16">
        <h2 className="reveal text-center font-display text-4xl font-bold">{t("howTitle")}</h2>
        <div className="grid w-full gap-10 md:grid-cols-3 md:gap-6">
          {STEPS.map((s) => (
            <div key={s.n} className="group reveal sticker-hover flex flex-col items-start gap-3 rounded-3xl border-[3px] border-ink bg-paper p-5 shadow-sticker-lg md:p-6">
              <div className={cn("relative mb-2 w-full animate-float", s.frame)}>
                <div className={cn("relative aspect-[9/5] overflow-hidden rounded-2xl border-[3px] border-ink bg-brand-violet", s.n === 3 && "animate-knock")}>
                  <Image
                    src={s.img}
                    alt={t(`steps.s${s.n}Alt`)}
                    width={s.w}
                    height={s.h}
                    sizes="(min-width: 768px) 360px, 92vw"
                    className="h-full w-full object-cover transition-transform duration-500 ease-bouncy group-hover:scale-110"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-gradient-to-r from-transparent via-paper/60 to-transparent"
                    style={{ animationDelay: `${s.n * 1.3}s` }}
                  />
                </div>
                {s.extras}
              </div>
              <span className="rounded-full border-2 border-ink bg-brand-pink px-3.5 py-0.5 font-display text-xl font-bold text-paper transition-transform duration-300 ease-bouncy group-hover:-rotate-12 group-hover:scale-125">
                {s.n}
              </span>
              <h3 className="font-display text-2xl font-bold">{t(`steps.s${s.n}Title`)}</h3>
              <p className="text-muted">{t(`steps.s${s.n}Body`)}</p>
            </div>
          ))}
        </div>
        <ButtonLink href="/studio">{t("startDesigning")}</ButtonLink>
      </div>
    </section>
  );
}
