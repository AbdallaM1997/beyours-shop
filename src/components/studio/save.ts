import type { TeeColor } from "@/lib/products";
import { PRINT_PARTS, type PrintPart } from "@/lib/tee-pattern";
import { createClient } from "@/lib/supabase/client";
import { finishDesignSave, startDesignSave } from "@/server/design-actions";
import type { StudioEditor } from "./editor";
import { exportDesign } from "./export";

export type SaveStep = "drawing" | "uploading" | "checking";
export type SaveResult = { ok: true; id: string; preview: Blob } | { ok: false; reason: string };

/** Uploads at a time: print files are big, phones have little bandwidth. */
const PARALLEL_UPLOADS = 3;

async function inBatches<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(run));
}

/**
 * Save the design: draw the print files in the browser, upload them straight to Storage with
 * signed URLs from the server, then let the server check the files and store the scene.
 */
export async function saveDesign(editor: StudioEditor, tee: { color: TeeColor; colorValue: string; size: string }, onStep: (s: SaveStep) => void): Promise<SaveResult> {
  onStep("drawing");
  const exported = await exportDesign(editor.scene(), tee.colorValue, tee.size, editor.currentGarment());
  const printParts = PRINT_PARTS.filter((p) => exported.prints[p]);

  const start = await startDesignSave({ color: tee.color, size: tee.size, printParts, assets: exported.assets.map((a) => a.type) });
  if (!start.ok) return { ok: false, reason: start.reason };

  onStep("uploading");
  const storage = createClient().storage;
  const fileFor = (u: (typeof start.uploads)[number]) =>
    u.role === "print" ? exported.prints[u.part as PrintPart]! : u.role === "preview" ? exported.preview : exported.assets[u.index!].blob;
  let uploadError: string | null = null;
  await inBatches(start.uploads, PARALLEL_UPLOADS, async (u) => {
    const file = fileFor(u);
    const { error } = await storage.from(u.bucket).uploadToSignedUrl(u.path, u.token, file, { contentType: file.type });
    if (error) uploadError ??= error.message;
  });
  if (uploadError) {
    console.error("design upload failed", uploadError);
    return { ok: false, reason: "upload" };
  }

  onStep("checking");
  const finish = await finishDesignSave(start.id, exported.scene);
  if (!finish.ok) return { ok: false, reason: finish.reason };
  return { ok: true, id: start.id, preview: exported.preview };
}
