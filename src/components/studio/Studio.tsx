"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { cart } from "@/components/cart/cart-store";
import { burst, flyToCart } from "@/components/motion/effects";
import { customPrintPrice } from "@/lib/custom-tee";
import { garmentOf } from "@/lib/design";
import { blankSlug, type Garment } from "@/lib/garments";
import { formatNumber } from "@/lib/price";
import { colorToken, type TeeColor } from "@/lib/products";
import { STICKERS } from "@/lib/studio";
import { STUDIO_FONTS } from "@/lib/studio-fonts";
import { areasOf, isSleevePart } from "@/lib/tee-pattern";
import type { StudioStyle } from "@/server/ai/guard";
import type { CustomTeeOffer } from "@/server/custom-tee";
import type { EditableDesign } from "@/server/designs";
import { cutOutOptions, cutOutPhoto } from "./cutout";
import type { EditorState, StudioEditor } from "./editor";
import { IdeaPanel, type IdeaTab, type Option } from "./IdeaPanel";
import { checkPhoto, readPhoto, toApiImage } from "./photo";
import type { SaveStep } from "./save";
import { SaveBox, type OrderOffer, type Saved } from "./SaveBox";
import { StudioStage } from "./StudioStage";
import { TeePanel } from "./TeePanel";

type AiReply = { images?: { mimeType: string; data: string }[]; remaining?: number; reason?: string };

const EMPTY: EditorState = {
  garment: "tee",
  view: "front",
  layers: [],
  selectedId: null,
  selectedCm: null,
  canUndo: false,
  canRedo: false,
  empty: true,
  printed: [],
  counts: { front: 0, back: 0 },
  revision: 0,
};

type Props = {
  aiAvailable: boolean;
  limit: number;
  signedIn: boolean;
  /** A saved design to reopen (/studio?design=<id>). */
  initial: EditableDesign | null;
  /** ?design= was given but the design can't be opened (expired, someone else's). */
  loadFailed: boolean;
  /** Price and stock of each custom garment; null without Supabase. */
  offers: Record<Garment, CustomTeeOffer | null> | null;
  /** The garment a new design starts on (`?garment=` on the Studio link). */
  startGarment?: Garment;
  /** The idea tab shown first (`?tab=` on the Studio link). */
  startTab?: IdeaTab;
};

/** The preview as a data URL too: the cart keeps it in localStorage. */
type SavedMark = Saved & { revision: number; garment: Garment; color: TeeColor; size: string; previewData: string };

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function Studio({ aiAvailable, limit, signedIn, initial, loadFailed, offers, startGarment, startTab }: Props) {
  const t = useTranslations("studio");
  const locale = useLocale();
  const editor = useRef<StudioEditor | null>(null);
  const [state, setState] = useState<EditorState>(EMPTY);
  const [color, setColor] = useState<TeeColor>(initial?.color ?? "blue");
  const [size, setSize] = useState(initial?.size ?? "6-7");
  const [garment, setGarment] = useState<Garment>(initial ? garmentOf(initial.scene) : (startGarment ?? "tee"));
  const offer = offers?.[garment] ?? null;
  const [remaining, setRemaining] = useState<number | null>(null);
  const [dayLimit, setDayLimit] = useState(limit);
  const [loginHelps, setLoginHelps] = useState(false);
  const [busy, setBusy] = useState<"generate" | "change" | "cutout" | null>(null);
  const [cutError, setCutError] = useState<"none" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [optionKind, setOptionKind] = useState<"ai" | "cartoon">("ai");
  const [photo, setPhoto] = useState<string | null>(null);
  const [saveStep, setSaveStep] = useState<SaveStep | null>(null);
  const [saved, setSaved] = useState<SavedMark | null>(null);
  const [saveError, setSaveError] = useState<string | null>(loadFailed ? t("save.loadFailed") : null);
  const [opened, setOpened] = useState(false);
  const [addedId, setAddedId] = useState<string | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const saveRef = useRef<HTMLDivElement>(null);

  const loadAllowance = useCallback(() => {
    if (!aiAvailable) return;
    fetch("/api/ai/generate")
      .then((r) => r.json())
      .then((d: { remaining?: number; limit?: number; loginHelps?: boolean }) => {
        setRemaining(d.remaining ?? 0);
        if (d.limit) setDayLimit(d.limit);
        setLoginHelps(!!d.loginHelps);
      })
      .catch(() => setRemaining(null));
  }, [aiAvailable]);
  useEffect(() => loadAllowance(), [loadAllowance]);

  // The login page opens in another tab (the design here isn't lost): look again on coming back.
  const usedUp = remaining === 0;
  useEffect(() => {
    if (!usedUp) return;
    window.addEventListener("focus", loadAllowance);
    return () => window.removeEventListener("focus", loadAllowance);
  }, [usedUp, loadAllowance]);

  const onReady = useCallback(
    (ed: StudioEditor) => {
      editor.current = ed;
      if (!initial) return ed.setGarment(garment);
      ed.setSize(initial.size);
      void ed.loadScene(initial.scene, initial.size).then(async () => {
        setOpened(true);
        // An unchanged reopened design is already saved: Add to cart uses it as it is.
        if (!initial.previewUrl) return;
        try {
          const previewData = await toDataUrl(await (await fetch(initial.previewUrl)).blob());
          const link = `${window.location.origin}/${locale}/studio?design=${initial.id}`;
          setSaved({ id: initial.id, previewUrl: initial.previewUrl, previewData, link, revision: ed.revisionNow(), garment: garmentOf(initial.scene), color: initial.color, size: initial.size });
        } catch {
          // Without the preview the next Add to cart simply saves a copy.
        }
      });
    },
    // The editor is created once; the design to open is fixed for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Prints are made for the chosen size, and pictures are checked for sharpness at it.
  useEffect(() => editor.current?.setSize(size), [size]);
  // Another garment: the layers move onto it, keeping their place on the chest.
  useEffect(() => editor.current?.setGarment(garment), [garment]);

  // Free the local preview picture when it's replaced or the Studio closes.
  useEffect(() => () => void (saved?.previewUrl.startsWith("blob:") && URL.revokeObjectURL(saved.previewUrl)), [saved]);

  const dirty = !saved || saved.revision !== state.revision || saved.color !== color || saved.size !== size || saved.garment !== garment;

  async function onSave(): Promise<SavedMark | null> {
    const ed = editor.current;
    if (!ed) return null;
    setSaveError(null);
    try {
      // Drawing the print files needs Fabric too: loaded on the first save.
      const { saveDesign } = await import("./save");
      const res = await saveDesign(ed, { color, colorValue: colorToken(color), size }, setSaveStep);
      if (!res.ok) {
        setSaveError(t.has(`save.errors.${res.reason}`) ? t(`save.errors.${res.reason}` as "save.errors.error") : t("save.errors.error"));
        return null;
      }
      const link = `${window.location.origin}/${locale}/studio?design=${res.id}`;
      // Reloading the page now reopens this design.
      window.history.replaceState(null, "", `?design=${res.id}`);
      setOpened(false);
      const mark = {
        id: res.id,
        previewUrl: URL.createObjectURL(res.preview),
        previewData: await toDataUrl(res.preview),
        link,
        revision: ed.revisionNow(),
        garment,
        color,
        size,
      };
      setSaved(mark);
      burst(saveRef.current, { count: 14, distance: 90 });
      return mark;
    } catch (err) {
      console.error("save failed", err);
      setSaveError(t("save.errors.error"));
      return null;
    } finally {
      setSaveStep(null);
    }
  }

  // Custom tee for the chosen colour and size: the blank's stock and the price for the printed sides.
  const variant = offer?.variants.find((v) => v.color === color && v.size === size);
  // Priced by where the ink is (body, back, each sleeve); as the front alone until something is on the tee.
  const areas = state.printed.length ? areasOf(state.printed) : (["front"] as const);
  const print = offer ? customPrintPrice(areas, offer) : null;
  const sleevesOff = !!offer?.onSale && offer.sleevePrice === null && state.printed.some(isSleevePart);
  const order: OrderOffer = {
    onSale: !!offer?.onSale && print !== null,
    noSleeves: sleevesOff,
    price: offer && print !== null ? offer.blankPrice + print : null,
    soldOut: !variant || variant.stock < 1,
    added: !dirty && !!saved && addedId === saved.id,
  };

  async function onAddToCart() {
    if (!offer || !variant || variant.stock < 1 || print === null) return;
    // Save first if the design changed: the cart line points at a saved design.
    const mark = !dirty && saved ? saved : await onSave();
    if (!mark) return;
    void flyToCart(stageRef.current?.querySelector("[aria-busy]") ?? stageRef.current, mark.previewData);
    cart.add({
      variantId: variant.id,
      slug: blankSlug(garment),
      name: offer.name,
      size,
      color,
      unitPrice: offer.blankPrice,
      customPrint: print,
      qty: 1,
      maxQty: variant.stock,
      designId: mark.id,
      preview: mark.previewData,
    });
    setAddedId(mark.id);
  }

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
    if (!data?.images) return setBusy(null);
    // Shown and placed as bare artwork: the white background cut away, mockups left out.
    const srcs = await cutOutOptions(data.images.map((img) => `data:${img.mimeType};base64,${img.data}`));
    setBusy(null);
    setOptionKind(input.tab === "cartoon" ? "cartoon" : "ai");
    setOptions(srcs.map((src, i) => ({ src, n: i + 1 })));
  }

  async function onPick(o: Option) {
    const name = t(optionKind === "cartoon" ? "tee.layerCartoon" : "tee.layerAi", { n: formatNumber(o.n, locale) });
    await editor.current?.addImage(o.src, "ai", name, { removeBackground: true, fraction: 0.62 });
  }

  // A "couldn't remove" note belongs to the photo it was about.
  useEffect(() => setCutError(null), [state.selectedId]);

  /** Remove a photo layer's background in the browser (people, or a plain background). */
  async function onRemoveBackground(id: string) {
    const picture = editor.current?.imageOf(id);
    if (!picture) return;
    setCutError(null);
    setBusy("cutout");
    try {
      const result = await cutOutPhoto(picture);
      if (result.canvas) editor.current?.setCutOut(id, result.canvas);
      else setCutError("none");
    } finally {
      setBusy(null);
    }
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
          startTab={startTab}
          aiAvailable={aiAvailable}
          remaining={remaining}
          limit={dayLimit}
          loginHelps={loginHelps}
          busy={busy === "cutout" ? null : busy}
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

      <section ref={stageRef} className="order-1 lg:order-2 lg:px-6 lg:py-8">
        <StudioStage color={colorToken(color)} state={state} onReady={onReady} onChange={setState} />
      </section>

      <section className="order-3 rounded-3xl border-[3px] border-ink bg-paper p-5 lg:rounded-none lg:border-0 lg:border-s-2 lg:border-line lg:p-8">
        <TeePanel
          garment={garment}
          onGarment={setGarment}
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
          onTextFont={(id) => {
            const font = STUDIO_FONTS.find((f) => f.id === id);
            if (font) void editor.current?.setTextFont(font);
          }}
          onRemoveBackground={(id) => void onRemoveBackground(id)}
          cutting={busy === "cutout"}
          cutError={cutError}
        />
        <div ref={saveRef} className="mt-5 flex flex-col gap-3">
          {opened && dirty && <p className="rounded-2xl bg-mist p-3 text-sm">{t("save.opened")}</p>}
          <SaveBox
            empty={state.empty}
            lowRes={state.layers.some((l) => l.lowRes)}
            dirty={dirty}
            step={saveStep}
            saved={saved}
            error={saveError}
            signedIn={signedIn}
            onSave={() => void onSave()}
            order={order}
            onAddToCart={() => void onAddToCart()}
          />
        </div>
      </section>
    </div>
  );
}
