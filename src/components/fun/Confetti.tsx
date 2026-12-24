import { cn } from "@/lib/cn";

/** Confetti in the brand colours: [left %, start offset s, fall time s, colour, shape]. */
const CONFETTI: [number, number, number, string, "dot" | "bar" | "star"][] = [
  [4, 0, 9, "bg-brand-lime", "bar"],
  [12, 3.5, 11, "bg-brand-pink", "dot"],
  [21, 1.2, 8, "bg-brand-yellow", "bar"],
  [30, 6, 10, "text-brand-lime", "star"],
  [38, 2.4, 12, "bg-paper", "dot"],
  [47, 7.5, 9, "bg-brand-pink", "bar"],
  [55, 0.8, 10.5, "text-brand-yellow", "star"],
  [63, 4.8, 8.5, "bg-brand-lime", "dot"],
  [71, 2, 11.5, "bg-brand-yellow", "bar"],
  [79, 5.6, 9.5, "text-brand-pink", "star"],
  [87, 1.6, 10, "bg-paper", "bar"],
  [95, 3, 12, "bg-brand-pink", "dot"],
];

/**
 * Confetti drifting down and spinning behind a section's content (put it inside a `relative
 * isolate overflow-hidden` section). It is already mid-fall when the page opens, and hidden for
 * prefers-reduced-motion.
 */
export function Confetti({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 -z-[5] overflow-hidden motion-reduce:hidden", className)}>
      {CONFETTI.map(([left, delay, dur, color, shape]) => (
        <span
          key={left}
          className={cn(
            "absolute -top-8 block animate-confetti",
            shape === "dot" && "size-3 rounded-full border-2 border-ink",
            shape === "bar" && "h-4 w-2 rounded-sm border-2 border-ink",
            shape === "star" && "text-2xl leading-none [text-shadow:2px_2px_0_#000]",
            color,
          )}
          style={{ left: `${left}%`, animationDelay: `-${delay}s`, animationDuration: `${dur}s` }}
        >
          {shape === "star" ? "★" : null}
        </span>
      ))}
    </div>
  );
}
