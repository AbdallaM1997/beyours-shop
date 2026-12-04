"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatNumber } from "@/lib/price";
import { colorToken, type TeeColor } from "@/lib/products";
import { STICKERS } from "@/lib/studio";
import type { StudioStyle } from "@/server/ai/guard";
import type { EditorState, StudioEditor } from "./editor";
import { IdeaPanel, type IdeaTab, type Option } from "./IdeaPanel";
import { checkPhoto, readPhoto, toApiImage } from "./photo";
import { StudioStage } from "./StudioStage";
import { TeePanel } from "./TeePanel";

type AiReply = { images?: { mimeType: string; data: string }[]; remaining?: number; reason?: string };

const EMPTY: EditorState = { side: "front", layers: [], selectedId: null, canUndo: false, canRedo: false };

export function Studio({ aiAvailable, limit }: { aiAvailable: boolean; limit: number }) {
  const t = useTranslations("studio");
  const locale = useLocale();
  const editor = useRef<StudioEditor | null>(null);
  const [state, setState] = useState<EditorState>(EMPTY);
  const [color, setColor] = useState<TeeColor>("blue");
  const [size, setSize] = useState("6-7");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState<"generate" | "change" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [optionKind, setOptionKind] = useState<"ai" | "cartoon">("ai");
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!aiAvailable) return;
    fetch("/api/ai/generate")
      .then((r) => r.json())
      .then((d: { remaining?: number }) => setRemaining(d.remaining ?? 0))
      .catch(() => setRemaining(null));
  }, [aiAvailable]);

  const onReady = useCallback((ed: StudioEditor) => {
    editor.current = ed;
  }, []);

  const selected = state.layers.find((l) => l.id === state.selectedId);

  async function callAi(body: Record<string, unknown>): Promise<AiReply | null> {
    setError(null);
    try {
      const res = await fetch("/api/ai/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json()) as AiReply;
      if (typeof data.remaining === "number") setRemaining(data.remaining);
      if (!res.ok || !data.images?.length) {
        setError(t.has(`errors.${data.reason}`) ? t(`errors.${data.reason}` as "errors.error") : t("errors.error"));
        return null;
      }
      return data;
    } catch {
      setError(t("errors.error"));
      return null;
    }
  }

  async function onPhoto(file: File, tab: IdeaTab | "layer") {
    const problem = checkPhoto(file);
    if (problem) return setError(t(`errors.${problem}`));
    setError(null);
    if (tab === "cartoon") {
      // Sent to the AI only: 1024 px is plenty and keeps the request small.
      setPhoto(await readPhoto(file, 1024));
      return;
    }
    await editor.current?.addImage(await readPhoto(file, 2400), "photo", t("tee.layerPhoto"));
  }

  async function onGenerate(input: { tab: "cartoon" | "imagine"; prompt: string; style: StudioStyle }) {
    setBusy("generate");
    const data = await callAi({
      mode: "generate",
      prompt: input.prompt,
      style: input.style,
      image: input.tab === "cartoon" && photo ? toApiImage(photo) : undefined,
    });
    setBusy(null);
    if (!data?.images) return;
    setOptionKind(input.tab === "cartoon" ? "cartoon" : "ai");
    setOptions(data.images.map((img, i) => ({ src: `data:${img.mimeType};base64,${img.data}`, n: i + 1 })));
  }

  async function onPick(o: Option) {
    const name = t(optionKind === "cartoon" ? "tee.layerCartoon" : "tee.layerAi", { n: formatNumber(o.n, locale) });
    await editor.current?.addImage(o.src, "ai", name, { removeBackground: true, fraction: 0.62 });
  }

  async function onChangeImage(instruction: string) {
    const id = selected?.kind === "ai" ? selected.id : null;
    const image = id ? editor.current?.imageOnWhite(id) : null;
    if (!id || !image) return;
    setBusy("change");
    const data = await callAi({ mode: "edit", prompt: instruction, image });
    setBusy(null);
    const img = data?.images?.[0];
    if (img) await editor.current?.replaceImage(id, `data:${img.mimeType};base64,${img.data}`);
  }

  return (
    <div className="grid gap-6 bg-mist px-4 py-6 lg:grid-cols-[minmax(300px,360px)_1fr_minmax(260px,320px)] lg:gap-0 lg:p-0">
      <section className="order-2 rounded-3xl border-[3px] border-ink bg-paper p-5 lg:order-1 lg:rounded-none lg:border-0 lg:border-e-2 lg:border-line lg:p-8">
        <IdeaPanel
          aiAvailable={aiAvailable}
          remaining={remaining}
          limit={limit}
          busy={busy}
          error={error}
          options={options}
          canChange={selected?.kind === "ai"}
          photo={photo}
          onPhoto={onPhoto}
          onGenerate={onGenerate}
          onPick={onPick}
          onChangeImage={onChangeImage}
        />
      </section>

      <section className="order-1 lg:order-2 lg:px-6 lg:py-8">
        <StudioStage color={colorToken(color)} state={state} onReady={onReady} onChange={setState} />
      </section>

      <section className="order-3 rounded-3xl border-[3px] border-ink bg-paper p-5 lg:rounded-none lg:border-0 lg:border-s-2 lg:border-line lg:p-8">
        <TeePanel
          color={color}
          size={size}
          state={state}
          onColor={setColor}
          onSize={setSize}
          onSelect={(id) => editor.current?.select(id)}
          onToggle={(id) => editor.current?.toggleVisible(id)}
          onRemove={(id) => editor.current?.remove(id)}
          onMove={(id, dir) => editor.current?.move(id, dir)}
          onAddText={() => editor.current?.addText(t("tee.textDefault"), "#FFBF03", "text")}
          onAddSticker={(id) => {
            const s = STICKERS.find((x) => x.id === id)!;
            void editor.current?.addImage(s.src, "sticker", t("tee.layerSticker", { name: t(`tee.sticker.${id}`) }), { fraction: 0.4 });
          }}
          onPhoto={(file) => onPhoto(file, "layer")}
          onText={(text, done) => editor.current?.setText(text, done)}
          onTextColor={(c) => editor.current?.setTextColor(c)}
        />
      </section>
    </div>
  );
}
