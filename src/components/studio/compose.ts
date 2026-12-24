import type { Garment } from "@/lib/garments";
import { compose, viewLayout, wrapsInto, type Mat, type Pt, type StudioView, type Wrap } from "@/lib/tee-pattern";

/** Draws a side's own layers into `ctx` through `m` (design units of that side → ctx pixels); sets its own transform. */
export type DrawSide = (view: StudioView, ctx: CanvasRenderingContext2D, m: Mat) => void;

const setMat = (ctx: CanvasRenderingContext2D, m: Mat) => ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);

function polygon(ctx: CanvasRenderingContext2D, pts: readonly Pt[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
}

/**
 * Draw art that runs off the other side of the flat tee and carries on onto this side (over the top
 * of a sleeve, round a side seam; see `wrapsInto`): only what is off that side's tee, and only
 * where it lands on this side's piece.
 */
export function drawWrap(g: Garment, ctx: CanvasRenderingContext2D, wrap: Wrap, base: Mat, draw: DrawSide) {
  const dest = viewLayout(g, wrap.to).parts.find((p) => p.part === wrap.part)!;
  const m = compose(base, wrap.mat);
  ctx.save();
  setMat(ctx, base);
  ctx.beginPath();
  polygon(ctx, dest.piece);
  ctx.clip();
  // Everything but the other side's own tee (it prints there, not here).
  setMat(ctx, m);
  ctx.beginPath();
  ctx.rect(-1e5, -1e5, 2e5, 2e5);
  for (const p of viewLayout(g, wrap.from).parts) polygon(ctx, p.outline);
  ctx.clip("evenodd");
  draw(wrap.from, ctx, m);
  ctx.restore();
}

/**
 * A side's art as it prints: its own layers, plus whatever carries on from the other side.
 * `base` takes this side's design units to `ctx` pixels.
 */
export function composeSide(g: Garment, ctx: CanvasRenderingContext2D, view: StudioView, base: Mat, draw: DrawSide, opts: { own?: boolean; wraps?: readonly Wrap[] } = {}) {
  if (opts.own !== false) {
    ctx.save();
    draw(view, ctx, base);
    ctx.restore();
  }
  for (const w of opts.wraps ?? wrapsInto(g, view)) drawWrap(g, ctx, w, base, draw);
}

/** Whether a canvas has any ink. */
export function hasInk(el: HTMLCanvasElement) {
  const d = el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true;
  return false;
}
