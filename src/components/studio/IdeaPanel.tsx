"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/price";
import type { StudioStyle } from "@/server/ai/guard";

export type { IdeaTab } from "@/lib/studio";
import { STUDIO_IDEA_KEY, type IdeaTab } from "@/lib/studio";
export const STYLES: StudioStyle[] = ["sticker", "cartoon", "pixel", "watercolor"];
const MAX_PROMPT = 200;

export type Option = { src: string; n: number };

type Props = {
  aiAvailable: boolean;
  remaining: number | null;
  limit: number;
  /** Not logged in, and logging in gives more free tries. */
  loginHelps: boolean;
  busy: "generate" | "change" | null;
  error: string | null;
  options: Option[];
  canChange: boolean;
  photo: string | null;
  onPhoto: (file: File, tab: IdeaTab) => void;
  onGenerate: (input: { tab: "cartoon" | "imagine"; prompt: string; style: StudioStyle }) => void;
  onPick: (option: Option) => void;
  onChangeImage: (instruction: string) => void;
  /** The tab shown first. */
  startTab?: IdeaTab;
};

const chip = "rounded-full border-2 px-3 py-1 text-sm font-bold transition-colors";

export function IdeaPanel(p: Props) {
  const t = useTranslations("studio");
  const locale = useLocale();
  const num = (n: number) => formatNumber(n, locale);
  const [tab, setTab] = useState<IdeaTab>(p.startTab ?? "imagine");
  const [prompt, setPrompt] = useState("");
  const [extra, setExtra] = useState("");
  const [style, setStyle] = useState<StudioStyle>("sticker");
  const [change, setChange] = useState("");
  const fileId = useId();
  const promptId = useId();
  const changeId = useId();

  // An idea picked on the Ideas page waits in sessionStorage (STUDIO_IDEA_KEY): fill it in once.
  useEffect(() => {
    let idea: string | null = null;
    try {
      idea = sessionStorage.getItem(STUDIO_IDEA_KEY);
      sessionStorage.removeItem(STUDIO_IDEA_KEY);
    } catch {
      return;
    }
    if (!idea?.trim()) return;
    setPrompt(idea.trim().slice(0, MAX_PROMPT));
    setTab("imagine");
  }, []);

  const ai = tab !== "upload";
  const canGenerate = p.aiAvailable && !p.busy && (p.remaining ?? 0) > 0 && (tab === "imagine" ? prompt.trim().length > 0 : !!p.photo);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("subtitle")}</p>
      </div>

      <div role="tablist" className="grid grid-cols-3 rounded-full bg-mist p-1 text-xs font-bold sm:text-sm">
        {(["upload", "cartoon", "imagine"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn("rounded-full px-2 py-2", tab === k ? "bg-ink text-paper" : "text-ink")}
          >
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab !== "imagine" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm">{t(tab === "upload" ? "uploadHint" : "cartoonHint")}</p>
          <label
            htmlFor={fileId}
            className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-ink bg-paper p-3 font-bold hover:bg-mist"
          >
            {tab === "cartoon" && p.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- local preview of the customer's photo
              <img src={p.photo} alt="" className="size-14 rounded-xl border-2 border-ink object-cover" />
            ) : (
              <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-xl bg-mist text-2xl">
                📷
              </span>
            )}
            {tab === "cartoon" && p.photo ? t("changePhoto") : t("choosePhoto")}
          </label>
          <input
            id={fileId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) p.onPhoto(file, tab);
              e.target.value = "";
            }}
          />
          <p className="text-xs text-muted">{t("photoPrivate")}</p>
        </div>
      )}

      {tab === "imagine" && (
        <div className="flex flex-col gap-2">
          <label htmlFor={promptId} className="text-sm font-bold">
            {t("describe")}
          </label>
          <div className="rounded-2xl border-[3px] border-ink bg-paper p-3 focus-within:shadow-sticker">
            <textarea
              id={promptId}
              value={prompt}
              maxLength={MAX_PROMPT}
              rows={3}
              placeholder={t("placeholder")}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full resize-none bg-transparent outline-none"
            />
            <p className="text-xs text-muted">{t("counter", { count: num(prompt.length), max: num(MAX_PROMPT) })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">{t("try")}</span>
            {(["try1", "try2", "try3"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setPrompt(t(k))} className={cn(chip, "border-line bg-paper text-xs")}>
                {t(k)}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "cartoon" && (
        <div className="flex flex-col gap-1">
          <label htmlFor={promptId} className="text-sm font-bold">
            {t("cartoonIdea")}
          </label>
          <input
            id={promptId}
            value={extra}
            maxLength={120}
            placeholder={t("cartoonPlaceholder")}
            onChange={(e) => setExtra(e.target.value)}
            className="rounded-full border-2 border-ink bg-paper px-4 py-2"
          />
        </div>
      )}

      {ai && (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-bold">{t("style")}</legend>
            <div className="flex flex-wrap gap-2">
              {STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={style === s}
                  onClick={() => setStyle(s)}
                  className={cn(chip, style === s ? "border-ink bg-brand-pink text-paper" : "border-line bg-paper")}
                >
                  {t(`styles.${s}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col items-center gap-1">
            <Button
              variant="yellow"
              className="w-full max-w-72"
              disabled={!canGenerate}
              onClick={() =>
                p.onGenerate({ tab: tab as "cartoon" | "imagine", prompt: tab === "imagine" ? prompt : extra.trim() || t("cartoonDefault"), style })
              }
            >
              <span aria-hidden="true" className={p.busy === "generate" ? "inline-block animate-spin" : "inline-block animate-twinkle"}>✦</span> {p.busy === "generate" ? t("generating") : t("generate")}
            </Button>
            <p className="text-xs text-muted" aria-live="polite">
              {p.aiAvailable ? (p.remaining !== null ? t("left", { remaining: num(p.remaining), limit: num(p.limit) }) : " ") : t("aiOff")}
            </p>
            {p.aiAvailable && p.remaining === 0 && p.loginHelps && (
              <Link href={{ pathname: "/login", query: { next: `/${locale}/studio` } }} target="_blank" className="text-center text-sm font-bold text-brand-blue underline">
                {t("loginForMore")}
              </Link>
            )}
          </div>
        </>
      )}

      {p.error && (
        <p role="alert" className="rounded-2xl border-2 border-brand-pink bg-paper p-3 text-sm font-bold text-brand-pink">
          {p.error}
        </p>
      )}

      {ai && p.options.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold">{t("pickOne")}</p>
          <ul className="grid grid-cols-4 gap-2">
            {p.options.map((o) => (
              <li key={o.src.slice(-40)} className="animate-pop-in" style={{ animationDelay: `${(o.n - 1) * 90}ms` }}>
                <button
                  type="button"
                  onClick={() => p.onPick(o)}
                  className="aspect-square w-full overflow-hidden rounded-2xl border-2 border-line bg-checker transition-transform duration-300 ease-bouncy hover:-rotate-2 hover:scale-105 hover:border-ink focus-visible:border-brand-pink active:scale-95"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- AI images are data URLs */}
                  <img src={o.src} alt={t("option", { n: num(o.n) })} className="size-full object-contain" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ai && p.aiAvailable && (
        <form
          className="flex flex-col gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (change.trim()) p.onChangeImage(change.trim());
          }}
        >
          <label htmlFor={changeId} className="sr-only">
            {t("changeLabel")}
          </label>
          <div className="flex items-center gap-2 rounded-full border-2 border-line bg-paper p-1 ps-4">
            <input
              id={changeId}
              value={change}
              maxLength={MAX_PROMPT}
              placeholder={t("changePlaceholder")}
              onChange={(e) => setChange(e.target.value)}
              disabled={!p.canChange || !!p.busy}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
            <button
              type="submit"
              disabled={!p.canChange || !!p.busy || !change.trim() || (p.remaining ?? 0) <= 0}
              className="rounded-full bg-brand-pink px-4 py-1.5 text-sm font-bold text-paper disabled:opacity-40"
            >
              {p.busy === "change" ? t("changing") : t("send")}
            </button>
          </div>
          {!p.canChange && <p className="text-xs text-muted">{t("changeHint")}</p>}
        </form>
      )}
    </div>
  );
}
