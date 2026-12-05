"use client";

import { CLEAN_BORDER_SHARE, lightBorderShare, maskCoverage, maskToAlpha, removeLightBackground, removePlainBackground } from "@/lib/remove-background";

export type CutOut = { src: string; clean: boolean };

/**
 * An AI drawing with its white background made transparent, as a PNG data URL. `clean` is false
 * when the picture runs to its edges (a shirt mockup or a photo), which can't be cut out.
 */
export async function cutOutDrawing(src: string): Promise<CutOut> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const clean = lightBorderShare(data.data, c.width, c.height) >= CLEAN_BORDER_SHARE;
  removeLightBackground(data.data, c.width, c.height);
  ctx.putImageData(data, 0, 0);
  return { src: c.toDataURL("image/png"), clean };
}

/**
 * Cut out every option; drop the ones that aren't bare drawings, unless that would leave none.
 */
export async function cutOutOptions(srcs: string[]): Promise<string[]> {
  const cut = await Promise.all(srcs.map((s) => cutOutDrawing(s).catch(() => ({ src: s, clean: false }))));
  const clean = cut.filter((c) => c.clean);
  return (clean.length ? clean : cut).map((c) => c.src);
}

// ——— Photos: "Remove background" ———

/** Google's people cut-out model (selfie segmenter, Apache-2.0), 250 KB, fetched on first use. */
const PEOPLE_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";
/** The engine itself is served from this site (copied by scripts/copy-mediapipe.mjs). */
const ENGINE_PATH = "/mediapipe";
/** The photo is read at this size for the cut-out; the mask is then stretched over the full photo. */
const SEGMENT_SIDE = 768;
/** Less of the photo than this found as a person: try the plain-background cut instead. */
const MIN_PERSON = 0.03;

type Segmenter = import("@mediapipe/tasks-vision").ImageSegmenter;
let segmenter: Promise<Segmenter> | null = null;

function loadSegmenter() {
  segmenter ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(ENGINE_PATH);
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: PEOPLE_MODEL, delegate: "CPU" },
      runningMode: "IMAGE",
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })().catch((err: unknown) => {
    segmenter = null;
    throw err;
  });
  return segmenter;
}

function sized(el: CanvasImageSource & { width: number; height: number }, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(el.width, el.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(el.width * scale));
  c.height = Math.max(1, Math.round(el.height * scale));
  c.getContext("2d")!.drawImage(el, 0, 0, c.width, c.height);
  return c;
}

/**
 * MediaPipe prints status lines such as "INFO: Created TensorFlow Lite XNNPACK delegate" through
 * console.error, which shows up as an error in the browser and Next's dev overlay. Hide only those
 * while it loads and runs.
 */
async function quietly<T>(run: () => Promise<T> | T): Promise<T> {
  const error = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("INFO:")) return;
    error(...args);
  };
  try {
    return await run();
  } finally {
    console.error = error;
  }
}

/** A person's mask for the photo, at the size it was read, or null if no one is in it. */
async function personMask(small: HTMLCanvasElement): Promise<HTMLCanvasElement | null> {
  const seg = await quietly(loadSegmenter);
  const result = await quietly(() => seg.segment(small));
  try {
    const mask = result.confidenceMasks?.[0];
    if (!mask) return null;
    const conf = mask.getAsFloat32Array();
    if (maskCoverage(conf) < MIN_PERSON) return null;
    const m = document.createElement("canvas");
    m.width = mask.width;
    m.height = mask.height;
    m.getContext("2d")!.putImageData(new ImageData(maskToAlpha(conf), mask.width, mask.height), 0, 0);
    return m;
  } finally {
    result.close();
  }
}

export type PhotoCutOut = { canvas: HTMLCanvasElement; how: "person" | "plain" } | { canvas: null; how: "none" };

/**
 * Remove a photo's background in the browser (the photo never leaves the device): people are cut
 * out with MediaPipe; anything else on a plain single-colour background has that colour removed.
 */
export async function cutOutPhoto(el: HTMLCanvasElement | HTMLImageElement): Promise<PhotoCutOut> {
  const full = sized(el, Infinity);
  const mask = await personMask(sized(full, SEGMENT_SIDE)).catch((err: unknown) => {
    console.error("Studio cut-out failed to load", err);
    return null;
  });
  const ctx = full.getContext("2d")!;
  if (mask) {
    ctx.globalCompositeOperation = "destination-in";
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mask, 0, 0, full.width, full.height);
    ctx.globalCompositeOperation = "source-over";
    return { canvas: full, how: "person" };
  }
  const data = ctx.getImageData(0, 0, full.width, full.height);
  if (!removePlainBackground(data.data, full.width, full.height)) return { canvas: null, how: "none" };
  ctx.putImageData(data, 0, 0);
  return { canvas: full, how: "plain" };
}
