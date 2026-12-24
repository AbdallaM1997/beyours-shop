/**
 * One-tap places for a layer ("Put it on: chest, left chest, sleeve…"), worked out from the
 * garment's own flat pattern so they land on the same spot of a tee, hoodie or sweatshirt.
 */
import type { Garment } from "./garments";
import { apply, bounds, chestBox, invert, partLayout, type PrintPart, type Pt, type StudioView } from "./tee-pattern";

export const VIEW_SPOTS = {
  front: ["chest", "logo", "full", "bottom", "rightSleeve", "leftSleeve"],
  back: ["nape", "full", "bottom", "leftSleeve", "rightSleeve"],
} as const satisfies Record<StudioView, readonly string[]>;
export type Spot = (typeof VIEW_SPOTS)[StudioView][number];

/** Where a layer goes (its middle, design units), the box it is fitted into and its turn in degrees. */
export type SpotBox = { x: number; y: number; width: number; height: number; angle: number };

/** A polygon's middle by area: stays on a slanted sleeve where the middle of its box may not. */
function centroid(poly: readonly Pt[]): Pt {
  let area = 0;
  let x = 0;
  let y = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  });
  return { x: x / (3 * area), y: y / (3 * area) };
}

export function spotBox(g: Garment, view: StudioView, spot: Spot): SpotBox {
  if (spot === "leftSleeve" || spot === "rightSleeve") {
    const part: PrintPart = view === "front" ? spot : spot === "leftSleeve" ? "leftSleeveBack" : "rightSleeveBack";
    const sleeve = partLayout(g, part);
    const toView = invert(sleeve.toLocal);
    const middle = apply(toView, centroid(sleeve.local));
    const b = bounds(sleeve.local);
    const side = Math.min(b.width, b.height) * 0.6;
    // Upright on the sleeve itself, which lies turned on the flat tee.
    return { ...middle, width: side, height: side, angle: (Math.atan2(toView[1], toView[0]) * 180) / Math.PI };
  }
  const chest = chestBox(g, view);
  const body = bounds(partLayout(g, view).piece);
  const w = chest.width;
  const at = (x: number, y: number, width: number, height: number): SpotBox => ({ x: chest.x + w * x, y, width: w * width, height: w * height, angle: 0 });
  switch (spot) {
    case "chest":
      return at(0.5, chest.y + w * 0.32, 0.85, 0.6);
    // The wearer's left: your right as you look at the front.
    case "logo":
      return at(0.8, chest.y + w * 0.2, 0.28, 0.28);
    case "nape":
      return at(0.5, chest.y + w * 0.08, 0.4, 0.2);
    case "full":
      return at(0.5, chest.y + chest.height / 2, 1.05, 1.15);
    case "bottom":
      return at(0.5, body.y + body.height * 0.82, 0.9, 0.3);
  }
}
