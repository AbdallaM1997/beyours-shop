/**
 * Make the plain light background of an AI sticker transparent, so the print sits on the tee
 * colour. Flood-fills from the image edges through near-white pixels only, so white parts
 * inside the drawing (teeth, eyes, the sticker border) stay. Works on raw RGBA bytes.
 */
export function removeLightBackground(data: Uint8ClampedArray, width: number, height: number, tolerance = 28): number {
  const isLight = (i: number) => data[i + 3] > 0 && data[i] >= 255 - tolerance && data[i + 1] >= 255 - tolerance && data[i + 2] >= 255 - tolerance;
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const p = y * width + x;
    if (!seen[p] && isLight(p * 4)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x++) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    push(0, y);
    push(width - 1, y);
  }

  let cleared = 0;
  while (stack.length) {
    const p = stack.pop()!;
    data[p * 4 + 3] = 0;
    cleared++;
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) push(x - 1, y);
    if (x < width - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < height - 1) push(x, y + 1);
  }
  return cleared;
}

/**
 * Share (0–1) of the edge pixels that are plain light background. A bare drawing on white is
 * close to 1; a shirt mockup or a photo, whose picture runs to the edges, is much lower and
 * can't be cut out cleanly.
 */
export function lightBorderShare(data: Uint8ClampedArray, width: number, height: number, tolerance = 28): number {
  let light = 0;
  let total = 0;
  const check = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    total++;
    if (data[i + 3] === 0 || (data[i] >= 255 - tolerance && data[i + 1] >= 255 - tolerance && data[i + 2] >= 255 - tolerance)) light++;
  };
  for (let x = 0; x < width; x++) {
    check(x, 0);
    if (height > 1) check(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    check(0, y);
    if (width > 1) check(width - 1, y);
  }
  return total ? light / total : 0;
}

/** Below this share of plain edge, a picture is not a bare drawing (see lightBorderShare). */
export const CLEAN_BORDER_SHARE = 0.9;

/**
 * Make a plain single-colour background transparent (a white wall, a studio backdrop, a scanned
 * drawing): the colour most of the edge shares is flood-filled away from the edges. Returns the
 * pixels cleared, or 0 when the edge isn't one colour (a busy photo).
 */
export function removePlainBackground(data: Uint8ClampedArray, width: number, height: number, tolerance = 40): number {
  const edge: number[] = [];
  for (let x = 0; x < width; x++) edge.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) edge.push(y * width, y * width + width - 1);
  const median = (c: number) => {
    const v = edge.map((p) => data[p * 4 + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  const bg = [median(0), median(1), median(2)];
  const near = (p: number) => {
    const i = p * 4;
    return data[i + 3] > 0 && Math.abs(data[i] - bg[0]) <= tolerance && Math.abs(data[i + 1] - bg[1]) <= tolerance && Math.abs(data[i + 2] - bg[2]) <= tolerance;
  };
  if (edge.filter(near).length / edge.length < 0.6) return 0;

  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (p: number) => {
    if (!seen[p] && near(p)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  edge.forEach(push);
  let cleared = 0;
  while (stack.length) {
    const p = stack.pop()!;
    data[p * 4 + 3] = 0;
    cleared++;
    const x = p % width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (p >= width) push(p - width);
    if (p < width * (height - 1)) push(p + width);
  }
  return cleared;
}

/** Share (0–1) of a segmentation mask that is the subject (confidence of at least `threshold`). */
export function maskCoverage(mask: Float32Array, threshold = 0.5): number {
  if (!mask.length) return 0;
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] >= threshold) n++;
  return n / mask.length;
}

/**
 * A subject mask as RGBA alpha (black pixels whose alpha is the subject's confidence, softened
 * between `lo` and `hi` so hair and edges fade instead of being cut jaggedly).
 */
export function maskToAlpha(mask: Float32Array, lo = 0.3, hi = 0.7): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(mask.length * 4);
  for (let i = 0; i < mask.length; i++) {
    const t = Math.min(1, Math.max(0, (mask[i] - lo) / (hi - lo)));
    out[i * 4 + 3] = Math.round(t * t * (3 - 2 * t) * 255);
  }
  return out;
}
