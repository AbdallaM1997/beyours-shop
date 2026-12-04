/** Product photos live in the public Storage bucket `product-images` at "<product id>/<uuid>.<ext>". */

export const PRODUCT_IMAGES_BUCKET = "product-images";
export const MAX_PRODUCT_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

/** Why a picked file can't be uploaded, or null if it's fine. Storage enforces the same limits. */
export function checkImageFile(file: { type: string; size: number }): "type" | "size" | null {
  if (!(file.type in IMAGE_TYPES)) return "type";
  if (file.size > MAX_IMAGE_BYTES) return "size";
  return null;
}

export function imagePathFor(productId: string, id: string, type: keyof typeof IMAGE_TYPES) {
  return `${productId}/${id}.${IMAGE_TYPES[type]}`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** True only for a photo path that belongs to this product (blocks paths into other folders). */
export function isProductImagePath(productId: string, path: string): boolean {
  return new RegExp(`^${productId}/${UUID}\\.(jpg|png|webp)$`, "i").test(path) && new RegExp(`^${UUID}$`, "i").test(productId);
}

/** Public URL for a stored photo, or null when Supabase isn't configured (sample data). */
export function productImageUrl(path: string, base = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** A new photo order must contain exactly the same photos. */
export function isReorderOf(current: string[], next: string[]): boolean {
  return current.length === next.length && new Set(next).size === next.length && next.every((p) => current.includes(p));
}
