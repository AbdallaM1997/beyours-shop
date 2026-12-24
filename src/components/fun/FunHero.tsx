import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Confetti } from "./Confetti";
import { Sticker } from "./Sticker";

/**
 * The playful page header shared by the storefront pages: the Home banner's violet burst
 * (public/brand/hero-bg.webp) with drifting confetti, brand stickers that move on their own and
 * twinkling sparkles round a big white title that pops in and jiggles now and then. `compact` is a
 * shorter band for simple pages (shop, size guide, shipping, FAQ). Entrances only move, never fade,
 * so the title still paints at once; all motion stops for prefers-reduced-motion.
 */
export function FunHero({ title, lead, compact = false, children }: { title: string; lead?: ReactNode; compact?: boolean; children?: ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden bg-brand-violet text-paper">
      <Image src="/brand/hero-bg.webp" alt="" fill sizes="100vw" className="-z-10 animate-breathe object-cover motion-reduce:animate-none" />
      <Confetti />

      <Sticker kind="bolt" className={cn("start-[5%] w-8 animate-wiggle md:w-11", compact ? "top-[18%]" : "top-[16%]")} />
      <Sticker kind="lips" className={cn("end-[5%] w-12 animate-kiss [animation-delay:-0.8s] md:w-16", compact ? "top-[10%] md:top-auto md:bottom-[14%]" : "top-[20%]")} />
      {!compact && <Sticker kind="peace" className="bottom-[10%] start-[10%] hidden w-20 origin-bottom animate-wave md:block" />}
      <span aria-hidden="true" className="absolute end-[16%] top-[14%] animate-twinkle text-2xl text-brand-yellow md:text-3xl">✦</span>
      <span aria-hidden="true" className="absolute bottom-[16%] start-[22%] animate-twinkle text-xl text-brand-lime [animation-delay:-1.1s] md:text-2xl">✦</span>

      <div className={cn("relative mx-auto flex max-w-4xl flex-col items-center gap-4 px-12 text-center md:px-6", compact ? "py-10 md:py-12" : "py-14 md:py-20")}>
        <h1 className="animate-pop-word font-display font-bold leading-[1.1]">
          <span
            className={cn(
              "block animate-jelly text-balance [animation-delay:2s] [text-shadow:0.05em_0.07em_0_rgb(0_0_0/0.7)]",
              compact ? "text-4xl md:text-5xl" : "text-[clamp(2.4rem,6vw,4.4rem)]",
            )}
          >
            {title}
          </span>
        </h1>
        {lead && <p className="max-w-2xl animate-rise-in text-balance font-display text-lg font-semibold leading-relaxed [animation-delay:0.25s] md:text-2xl">{lead}</p>}
        {children}
      </div>
    </section>
  );
}

/** A section heading with a hand-drawn lime squiggle under it that wiggles. */
export function FunTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn("reveal flex flex-col items-center gap-1 text-center font-display text-3xl font-bold md:text-4xl", className)}>
      {children}
      <svg viewBox="0 0 120 14" aria-hidden="true" className="h-3 w-28 animate-wiggle text-brand-pink">
        <path d="M2 8 Q12 1 22 8 T42 8 T62 8 T82 8 T102 8 T118 7" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </svg>
    </h2>
  );
}
