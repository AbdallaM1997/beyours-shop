export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

export type PhotoError = "photoType" | "photoBig";

export function checkPhoto(file: File): PhotoError | null {
  if (!PHOTO_TYPES.includes(file.type)) return "photoType";
  if (file.size > MAX_PHOTO_BYTES) return "photoBig";
  return null;
}

/** Read a photo, shrink it so its longest side is at most `maxSide`, and return a data URL. */
export async function readPhoto(file: File, maxSide: number, type: "image/jpeg" | "image/png" = "image/jpeg"): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bitmap.width * scale);
  c.height = Math.round(bitmap.height * scale);
  const ctx = c.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c.toDataURL(type, 0.9);
}

/** Split a data URL into what the AI route expects. */
export function toApiImage(dataUrl: string) {
  const [head, data] = dataUrl.split(",");
  return { mimeType: head.slice(5, head.indexOf(";")), data };
}
