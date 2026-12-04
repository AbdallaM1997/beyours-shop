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
