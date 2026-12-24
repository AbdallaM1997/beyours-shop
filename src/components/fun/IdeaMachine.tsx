"use client";

import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { burst } from "@/components/motion/effects";
import { cn } from "@/lib/cn";
import { ideaSentence, MAX_IDEA_NAME, nextIdea, type IdeaPick } from "@/lib/ideas";
import { StudioIdeaLink } from "./StudioIdeaLink";

const SLOTS = [
  { part: "who", cls: "bg-brand-pink text-paper -rotate-2" },
  { part: "what", cls: "bg-brand-yellow text-ink rotate-1" },
  { part: "where", cls: "bg-brand-lime text-ink -rotate-1" },
] as const;

/**
 * The Ideas page's idea machine: three sticker slots (who, doing what, where) that drop in new
 * words when you press the dice button, an optional name field, and "Use this idea", which opens
 * the Studio with the sentence typed in. The first idea is fixed so the page renders the same on
 * the server and in the browser.
 */
export function IdeaMachine() {
  const t = useTranslations("ideas.machine");
  const words = {
    who: t.raw("who") as string[],
    what: t.raw("what") as string[],
    where: t.raw("where") as string[],
  };
  const [pick, setPick] = useState<IdeaPick>([0, 0, 0]);
  const [turns, setTurns] = useState(0);
  const [name, setName] = useState("");
  const nameId = useId();
  const dice = useRef<HTMLButtonElement>(null);

  const parts: [string, string, string] = [words.who[pick[0]], words.what[pick[1]], words.where[pick[2]]];
  const sentence = ideaSentence(parts, name, (n) => t("withName", { name: n }));

  const shuffle = () => {
    setPick((p) => nextIdea([words.who.length, words.what.length, words.where.length], p));
    setTurns((n) => n + 1);
    burst(dice.current, { count: 12, distance: 70 });
  };

  return (
    <div className="reveal relative mx-auto flex w-full max-w-3xl flex-col items-center gap-6 rounded-[28px] border-[3px] border-ink bg-paper p-6 shadow-sticker-lg md:p-10">
      <span aria-hidden="true" className="absolute -top-6 start-6 animate-float text-5xl">🎰</span>
      <p className="text-center font-bold text-muted">{t("hint")}</p>

      <div className="flex flex-wrap items-center justify-center gap-3 md:gap-4" aria-live="polite">
        {SLOTS.map((s, i) => (
          <span key={s.part} className="overflow-hidden rounded-2xl">
            <span
              // A new key on each press replays the drop-in.
              key={`${s.part}-${turns}`}
              className={cn(
                "inline-block animate-slot rounded-2xl border-[3px] border-ink px-4 py-2 font-display text-2xl font-bold shadow-sticker md:text-3xl",
                s.cls,
              )}
              style={{ animationDelay: `${i * 0.12}s` }}
            >
              {parts[i]}
            </span>
          </span>
        ))}
      </div>

      <div className="flex w-full max-w-sm flex-col gap-1.5">
        <label htmlFor={nameId} className="text-sm font-bold">{t("nameLabel")}</label>
        <input
          id={nameId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_IDEA_NAME}
          placeholder={t("namePlaceholder")}
          autoComplete="off"
          className="rounded-full border-[3px] border-ink px-5 py-2.5 font-bold outline-none focus:shadow-sticker"
        />
      </div>

      <p className="text-center font-display text-xl font-semibold text-brand-blue md:text-2xl">“{sentence}”</p>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          ref={dice}
          type="button"
          onClick={shuffle}
          className="group inline-flex items-center gap-2 rounded-full border-[3px] border-ink bg-brand-yellow px-6 py-3 font-display text-xl font-bold shadow-sticker transition-transform duration-300 ease-bouncy hover:-translate-y-1 active:translate-y-0.5"
        >
          <span key={turns} aria-hidden="true" className={cn("inline-block text-2xl", turns > 0 && "animate-roll")}>🎲</span>
          {t("shuffle")}
        </button>
        <StudioIdeaLink
          idea={sentence}
          className="inline-flex items-center gap-2 rounded-full border-[3px] border-ink bg-brand-pink px-6 py-3 font-display text-xl font-bold text-paper shadow-sticker transition-transform duration-300 ease-bouncy [text-shadow:2px_2px_0_var(--color-ink)] hover:-translate-y-1"
        >
          ✦ {t("use")}
        </StudioIdeaLink>
      </div>
    </div>
  );
}
