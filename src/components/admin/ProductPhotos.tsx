"use client";

import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import {
  checkImageFile,
  IMAGE_TYPES,
  imagePathFor,
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGES_BUCKET,
  productImageUrl,
} from "@/lib/product-images";
import { createClient } from "@/lib/supabase/client";
import { addProductImages, removeProductImage, reorderProductImages, type PhotosResult } from "@/server/admin-products";

const small = "rounded-full border-2 border-ink bg-paper px-2.5 py-0.5 text-xs font-extrabold disabled:opacity-40";

/**
 * Photos for one product. Files go straight from the browser to Storage with the staff member's
 * session (Storage rules allow staff only); the server then checks and saves the list.
 */
export function ProductPhotos({ productId, name, initial, canEdit }: { productId: string; name: string; initial: string[]; canEdit: boolean }) {
  const [images, setImages] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const room = MAX_PRODUCT_IMAGES - images.length;

  function apply(result: PhotosResult, done?: string) {
    if (result.ok) {
      setImages(result.images);
      setError(null);
      setStatus(done ?? null);
    } else {
      setError(result.error);
      setStatus(null);
    }
  }

  function upload(files: File[]) {
    setError(null);
    const picked = files.slice(0, room);
    const problems: string[] = [];
    if (files.length > room) problems.push(`Only ${room} more photo${room === 1 ? "" : "s"} fit (up to ${MAX_PRODUCT_IMAGES}).`);
    const ok = picked.filter((f) => {
      const why = checkImageFile(f);
      if (why) problems.push(`${f.name}: ${why === "type" ? "use a JPEG, PNG or WebP photo" : "bigger than 5 MB"}.`);
      return !why;
    });

    startTransition(async () => {
      const supabase = createClient();
      const paths: string[] = [];
      for (const [i, file] of ok.entries()) {
        setStatus(`Uploading ${i + 1} of ${ok.length}…`);
        const path = imagePathFor(productId, crypto.randomUUID(), file.type as keyof typeof IMAGE_TYPES);
        const { error: upErr } = await supabase.storage.from(PRODUCT_IMAGES_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (upErr) problems.push(`${file.name}: upload failed.`);
        else paths.push(path);
      }
      if (paths.length) {
        const result = await addProductImages(productId, paths);
        // Don't leave files nobody can see.
        if (!result.ok) await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove(paths);
        apply(result, `Added ${paths.length} photo${paths.length === 1 ? "" : "s"}.`);
      } else {
        setStatus(null);
      }
      if (problems.length) setError((prev) => [prev, ...problems].filter(Boolean).join(" "));
      if (fileInput.current) fileInput.current.value = "";
    });
  }

  function move(from: number, to: number) {
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    startTransition(async () => apply(await reorderProductImages(productId, next)));
  }

  function remove(path: string) {
    if (!window.confirm("Delete this photo? It's removed from the shop straight away.")) return;
    startTransition(async () => apply(await removeProductImage(productId, path), "Photo deleted."));
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border-2 border-line bg-paper p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">Photos</h2>
        <span className="text-sm font-bold text-muted">
          {images.length} of {MAX_PRODUCT_IMAGES} · the first is shown on shop cards
        </span>
      </div>

      {images.length === 0 && <p className="text-muted">No photos yet. The shop shows the coloured tee drawing until you add one.</p>}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {images.map((path, i) => {
          const url = productImageUrl(path);
          return (
            <li key={path} className="flex flex-col gap-2 rounded-xl border-2 border-ink p-2">
              <div className="relative aspect-square overflow-hidden rounded-lg bg-mist">
                {url && <Image src={url} alt={`${name}, photo ${i + 1}`} fill sizes="(min-width: 640px) 200px, 45vw" className="object-cover" />}
                {i === 0 && <span className="absolute start-1.5 top-1.5 rounded-md bg-brand-yellow px-1.5 text-xs font-extrabold">Main</span>}
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-1">
                  {i > 0 && (
                    <button type="button" disabled={busy} onClick={() => move(i, 0)} className={small}>
                      Make main
                    </button>
                  )}
                  <button type="button" disabled={busy || i === 0} onClick={() => move(i, i - 1)} className={small} aria-label={`Move photo ${i + 1} earlier`}>
                    ←
                  </button>
                  <button type="button" disabled={busy || i === images.length - 1} onClick={() => move(i, i + 1)} className={small} aria-label={`Move photo ${i + 1} later`}>
                    →
                  </button>
                  <button type="button" disabled={busy} onClick={() => remove(path)} className={`${small} text-brand-pink`}>
                    Delete
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {canEdit && room > 0 && (
        <label className="flex w-fit cursor-pointer items-center gap-2 rounded-full border-2 border-ink bg-brand-yellow px-4 py-2 font-extrabold has-[:disabled]:opacity-50">
          {busy ? "Working…" : "Add photos"}
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={busy}
            className="sr-only"
            onChange={(e) => upload([...(e.target.files ?? [])])}
          />
        </label>
      )}
      {canEdit && <p className="text-sm text-muted">JPEG, PNG or WebP, up to 5 MB each. Square photos look best.</p>}
      {status && <p role="status" className="font-bold text-brand-blue">{status}</p>}
      {error && <p role="alert" className="font-bold text-brand-pink">{error}</p>}
    </section>
  );
}
