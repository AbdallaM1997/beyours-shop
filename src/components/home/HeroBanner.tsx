import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/** One outline of sticker lettering: its thickness (em) and colour, and an offset for the drop shadow. */
type Layer = { r: number; c: string; dx?: number; dy?: number };

/** A round outline of radius `r` em: shadows all the way round (and half way in, so it has no gaps). */
function ring(r: number, c: string) {
  const out: string[] = [];
  for (const k of [0.5, 1]) {
    for (let a = 0; a < 360; a += 15) {
      const rad = (a * Math.PI) / 180;
      out.push(`${(Math.cos(rad) * r * k).toFixed(3)}em ${(Math.sin(rad) * r * k).toFixed(3)}em 0 ${c}`);
    }
  }
  return out.join(",");
}

/**
 * Lettering like a sticker cut out round its words: round outlines stacked behind the letters,
 * outermost first. The copies behind are drawn from CSS (`data-text`), so the words are in the page once.
 */
function StickerWord({ children, layers, outline, fill, className }: { children: string; layers: Layer[]; outline: Layer; fill: string; className?: string }) {
  const style = (l: Layer, color = l.c) => ({ color, textShadow: ring(l.r, l.c), translate: l.dx ? `${l.dx}em ${l.dy}em` : undefined }) as CSSProperties;
  return (
    <span className={cn("relative inline-block whitespace-nowrap", className)}>
      {layers.map((l, i) => (
        <span key={i} aria-hidden="true" data-text={children} className="absolute inset-0 before:content-[attr(data-text)]" style={style(l)} />
      ))}
      <span className="relative" style={style(outline, fill)}>
        {children}
      </span>
    </span>
  );
}

const HEART = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];

/** A pixel heart: full, half or empty (outline only), like the banner's game "lives". */
function PixelHeart({ fill, delay }: { fill: "full" | "half" | "empty"; delay: string }) {
  const on = (x: number, y: number) => HEART[y]?.[x] === "X";
  const cells: { x: number; y: number; edge: boolean }[] = [];
  HEART.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== "X") return;
      const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
      cells.push({ x, y, edge });
    }),
  );
  return (
    <svg viewBox="-0.5 -0.5 8 7" className="h-9 w-10 animate-beat md:h-12 md:w-14" style={{ animationDelay: delay }} aria-hidden="true">
      {cells.map(({ x, y, edge }) => {
        const filled = fill === "full" || (fill === "half" && x <= 3);
        if (!edge && !filled) return null;
        return <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={edge ? "var(--color-ink)" : "var(--color-brand-pink)"} />;
      })}
      {cells
        .filter((c) => c.edge && (fill === "full" || (fill === "half" && c.x <= 3)))
        .map(({ x, y }) => (
          <rect key={`i${x}-${y}`} x={x + 0.25} y={y + 0.25} width="0.5" height="0.5" fill="var(--color-brand-pink)" />
        ))}
    </svg>
  );
}

/** The banner's lighter violet zigzags, slowly sliding sideways. */
function Zigzags() {
  return (
    <svg className="absolute inset-y-0 -start-[240px] h-full w-[calc(100%+480px)] animate-pan motion-reduce:animate-none" aria-hidden="true">
      <defs>
        <pattern id="hero-zigzag" width="240" height="240" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
          <path d="M-20 60 L40 20 L70 70 L130 30 L160 80 L220 40 L260 80" fill="none" stroke="var(--color-brand-violet-light)" strokeWidth="26" strokeLinejoin="round" />
          <path d="M-20 190 L30 150 L70 200 L120 160" fill="none" stroke="var(--color-brand-violet-light)" strokeWidth="20" strokeLinejoin="round" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hero-zigzag)" />
    </svg>
  );
}

/** A thick lime ring, partly off the banner's edge, drifting gently. */
function Ring({ className, delay }: { className: string; delay?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("absolute aspect-square animate-drift rounded-full border-brand-lime border-[clamp(16px,2.6vw,38px)]", className)}
      style={{ animationDelay: delay }}
    />
  );
}

/**
 * The Home banner: "Let them wear who they are". A real photo of a kid in a custom tee (cut out of
 * the campaign banner, public/brand/hero-kid.png) beside sticker lettering, pixel hearts and lime
 * rings on the banner's violet. Every piece moves on its own; entrances only move (never fade), so
 * the page still paints at once, and all motion stops for prefers-reduced-motion.
 */
export function HeroBanner() {
  const t = useTranslations("home.banner");
  const tHome = useTranslations("home");
  const ar = useLocale() === "ar";
  return (
    <section className="relative isolate overflow-hidden bg-brand-violet text-paper">
      <Zigzags />
      <Ring className="-start-[9vw] -top-[11vw] w-[18vw] min-w-32" delay="-2s" />
      <Ring className="-end-[6vw] -top-[6vw] w-[20vw] min-w-36" />
      <Ring className="-bottom-[10vw] -end-[4vw] w-[24vw] min-w-40" delay="-5s" />

      <div className="relative mx-auto grid max-w-7xl items-end gap-2 px-4 pt-8 md:grid-cols-[1.15fr_1fr] md:gap-6 md:px-16 md:pt-12">
        <div className="flex flex-col items-center gap-5 pb-2 text-center md:items-start md:pb-20 md:text-start">
          <div className="flex gap-1 md:-mb-2 md:self-start">
            <PixelHeart fill="full" delay="0s" />
            <PixelHeart fill="half" delay="0.2s" />
            <PixelHeart fill="empty" delay="0.4s" />
          </div>

          <h1 className="flex flex-col items-center font-display font-bold leading-[1.05] md:items-start">
            <span className="block animate-pop-word">
              <StickerWord
                className={ar ? "text-[clamp(2.8rem,7vw,5.6rem)]" : "text-[clamp(2.4rem,5.6vw,4.6rem)]"}
                layers={[
                  { r: 0.15, c: "var(--color-ink)", dx: 0.04, dy: 0.06 },
                  { r: 0.15, c: "var(--color-paper)" },
                ]}
                outline={{ r: 0.06, c: "var(--color-ink)" }}
                fill="var(--color-paper)"
              >
                {t("line1")}
              </StickerWord>
            </span>
            <span className="-mt-[0.15em] block animate-pop-word [animation-delay:0.25s]">
              <span className="block animate-wiggle [animation-delay:2.5s]">
                <StickerWord
                  className={ar ? "text-[clamp(4.2rem,12vw,9.5rem)]" : "text-[clamp(3rem,7.4vw,6.2rem)]"}
                  layers={[
                    { r: 0.2, c: "var(--color-ink)", dx: 0.05, dy: 0.07 },
                    { r: 0.2, c: "var(--color-paper)" },
                    { r: 0.16, c: "var(--color-brand-pink)" },
                  ]}
                  outline={{ r: 0.055, c: "var(--color-ink)" }}
                  fill="var(--color-brand-lime)"
                >
                  {t("line2")}
                </StickerWord>
              </span>
            </span>
          </h1>

          <p className="max-w-xl animate-rise-in text-lg font-semibold leading-relaxed [animation-delay:0.4s] md:text-2xl">
            {t.rich("lead", { b: (chunks) => <b className="font-extrabold">{chunks}</b> })}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 md:justify-start">
            <span className="animate-pop-word [animation-delay:0.6s]">
              <Link
                href={{ pathname: "/studio", query: { tab: "cartoon" } }}
                className="inline-block animate-wiggle rounded-lg border-[3px] border-ink bg-brand-pink px-6 py-3 font-display text-xl font-bold shadow-sticker-lg transition-transform duration-300 ease-bouncy [animation-delay:4s] [text-shadow:2px_2px_0_var(--color-ink),-1px_-1px_0_var(--color-ink),1px_-1px_0_var(--color-ink),-1px_1px_0_var(--color-ink)] hover:-translate-y-1 hover:shadow-[8px_8px_0_#000] md:px-8 md:py-4 md:text-2xl"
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
        <div className="relative mx-auto w-full max-w-[330px] animate-rise-in [animation-delay:0.1s] md:max-w-[520px]">
          <div className="animate-bob [animation-delay:1s]">
            <Image src="/brand/hero-kid.png" alt={t("kidAlt")} width={697} height={886} priority sizes="(min-width: 768px) 520px, 330px" className="h-auto w-full select-none" draggable={false} />
          </div>
          <span aria-hidden="true" className="absolute start-[6%] top-[18%] animate-twinkle text-3xl text-brand-lime md:text-5xl">✦</span>
          <span aria-hidden="true" className="absolute end-[4%] top-[8%] animate-twinkle text-2xl text-brand-yellow [animation-delay:-1.2s] md:text-4xl">✦</span>
          <span aria-hidden="true" className="absolute end-[10%] top-[48%] animate-twinkle text-xl text-brand-pink [animation-delay:-0.6s] md:text-3xl">✦</span>
        </div>
      </div>
    </section>
  );
}
