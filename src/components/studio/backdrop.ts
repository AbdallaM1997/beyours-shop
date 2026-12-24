import type { LightPattern } from "@/lib/studio-scene";

const SIZE = 512;
/** The blur: how far each pass spreads (px of SIZE), copies per pass, passes. */
const BLUR = 6;
const COPIES = 8;
const PASSES = 5;

/** Shadow shapes in black on white, sharp; `lightPattern` softens them. */
function drawShapes(ctx: CanvasRenderingContext2D, kind: LightPattern) {
  const s = SIZE;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = "#000";
  if (kind === "leaves") {
    // Two branches reaching in from the corners, with leaves either side. Fixed, so the wall and the garment match.
    const branch = (x: number, y: number, turn: number, length: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.fillRect(0, -3, length, 6);
      for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1;
        const size = 44 - i * 2.2;
        ctx.save();
        ctx.translate((length * (i + 1)) / 9, 0);
        ctx.rotate(side * (0.75 + 0.12 * (i % 3)));
        ctx.beginPath();
        ctx.ellipse(size, 0, size, size * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    };
    branch(-10, 40, 0.42, 300);
    branch(s + 10, 120, Math.PI - 0.5, 270);
    branch(60, s + 10, -0.95, 230);
    branch(s - 20, s + 20, -2.1, 250);
    return;
  }
  // Light through a window: everything outside the panes is dark, slanted as if the sun is high to one side.
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = "#fff";
  ctx.setTransform(1, 0.22, -0.12, 1, 34, -56);
  if (kind === "window") {
    for (let col = 0; col < 2; col++) for (let row = 0; row < 3; row++) ctx.fillRect(48 + col * 212, 40 + row * 160, 194, 142);
  } else {
    for (let y = -40; y < s + 80; y += 46) ctx.fillRect(30, y, 450, 27);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * A light pattern as a soft picture: white where light passes, `dark` where it doesn't. Softened by
 * averaging shifted copies, which every browser can do (canvas blur filters aren't everywhere).
 */
export function lightPattern(kind: LightPattern, dark: number): HTMLCanvasElement {
  const canvas = (n: number) => Object.assign(document.createElement("canvas"), { width: n, height: n });
  const sharp = canvas(SIZE);
  drawShapes(sharp.getContext("2d")!, kind);
  // A few light passes, not one long one: colours are whole numbers, so averaging many copies at once leaves rings.
  let soft = sharp;
  for (let pass = 0; pass < PASSES; pass++) {
    const next = canvas(SIZE);
    const c = next.getContext("2d")!;
    // The nth copy at 1/n opacity leaves an even average of them all.
    for (let n = 1; n <= COPIES; n++) {
      const turn = ((n + pass / PASSES) / COPIES) * Math.PI * 2;
      c.globalAlpha = 1 / n;
      c.drawImage(soft, BLUR * Math.cos(turn), BLUR * Math.sin(turn));
    }
    soft = next;
  }
  const ctx = soft.getContext("2d")!;
  ctx.globalAlpha = 1;
  // Lift the black to `dark`.
  ctx.globalCompositeOperation = "lighten";
  const g = Math.round(dark * 255);
  ctx.fillStyle = `rgb(${g},${g},${g})`;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return soft;
}

/** Paint the wall: its colour, a pool of light behind the garment, the light pattern and darker corners. */
export function paintBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number, color: string, pattern: LightPattern | null) {
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  const reach = Math.hypot(width, height) / 2;
  const glow = ctx.createRadialGradient(width / 2, height * 0.42, 0, width / 2, height * 0.42, reach);
  glow.addColorStop(0, "rgba(255,255,255,0.32)");
  glow.addColorStop(0.6, "rgba(255,255,255,0)");
  glow.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  if (pattern) {
    ctx.globalCompositeOperation = "multiply";
    // Cover the wall, keeping the pattern's shape.
    const side = Math.max(width, height) * 1.05;
    ctx.drawImage(lightPattern(pattern, 0.62), (width - side) / 2, (height - side) / 2, side, side);
    ctx.globalCompositeOperation = "source-over";
  }
}
