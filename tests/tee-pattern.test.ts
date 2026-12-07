import { describe, expect, it } from "vitest";
import { customPrintPrice } from "@/lib/custom-tee";
import { sizeChart } from "@/lib/size-guide";
import {
  apply,
  areasOf,
  BODY_WIDTH_UNITS,
  bounds,
  chestBox,
  cmPerUnit,
  fromTexture,
  invert,
  MAX_PRINT_PIXELS,
  measureInk,
  partAt,
  partLayout,
  partView,
  placementFits,
  placementFor,
  placementPx,
  pointInPolygon,
  PRINT_PARTS,
  printDpiFor,
  printTransform,
  teeDpi,
  viewLayout,
  wrapsInto,
} from "@/lib/tee-pattern";
import { TEE_PATTERN } from "@/lib/tee-pattern-data";

const centre = (pts: { x: number; y: number }[]) => {
  const b = bounds(pts);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

describe("the flat tee", () => {
  it("has the body in the middle and a sleeve half on each side, on the tee", () => {
    for (const view of ["front", "back"] as const) {
      const l = viewLayout(view);
      expect(l.parts.map((p) => p.part).sort()).toEqual(
        (view === "front" ? ["front", "leftSleeve", "rightSleeve"] : ["back", "leftSleeveBack", "rightSleeveBack"]).sort(),
      );
      for (const p of l.parts) {
        const b = bounds(p.outline);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(l.width);
        expect(b.y + b.height).toBeLessThanOrEqual(l.height);
      }
      // Tee-shaped: wider than the body, taller than wide-ish.
      expect(l.width).toBeGreaterThan(bounds(partLayout(view).outline).width * 1.4);
      expect(l.height / l.width).toBeGreaterThan(0.75);
    }
  });

  it("puts the wearer's left sleeve on your right from the front and on your left from the back", () => {
    const mid = viewLayout("front").width / 2;
    expect(centre(partLayout("leftSleeve").outline).x).toBeGreaterThan(mid);
    expect(centre(partLayout("rightSleeve").outline).x).toBeLessThan(mid);
    const backMid = viewLayout("back").width / 2;
    expect(centre(partLayout("leftSleeveBack").outline).x).toBeLessThan(backMid);
    expect(partView("leftSleeveBack")).toBe("back");
  });

  it("finds the part under a point, and nothing off the tee", () => {
    expect(partAt("front", centre(partLayout("front").piece))).toBe("front");
    expect(partAt("front", centre(partLayout("leftSleeve").piece))).toBe("leftSleeve");
    expect(partAt("front", { x: 1, y: viewLayout("front").height - 1 })).toBeNull();
  });

  it("maps the flat tee to the 3D tee's texture and back", () => {
    for (const part of PRINT_PARTS) {
      const l = partLayout(part);
      const c = centre(l.piece);
      const p = pointInPolygon(c, l.piece) ? c : l.piece[0];
      const uv = apply(l.toTexture, p);
      expect(uv.x).toBeGreaterThanOrEqual(0);
      expect(uv.x).toBeLessThanOrEqual(1);
      if (!pointInPolygon(c, l.piece)) continue;
      expect(fromTexture(uv)).toMatchObject({ view: partView(part), part, point: { x: expect.closeTo(c.x, 6), y: expect.closeTo(c.y, 6) } });
    }
    // Back and front of the body sit on their own pieces of the texture.
    const u = (part: "front" | "back") => apply(partLayout(part).toTexture, centre(partLayout(part).piece)).x;
    const piece = (name: keyof typeof TEE_PATTERN) => bounds(TEE_PATTERN[name].outline.map(([x, y]) => ({ x, y })));
    expect(u("front")).toBeGreaterThan(piece("front").x);
    expect(u("back")).toBeLessThan(piece("back").x + piece("back").width);
    expect(fromTexture({ x: 0.999, y: 0.999 })).toBeNull();
  });
});

describe("sizes", () => {
  it("makes the front as wide as the size chart's chest", () => {
    for (const row of sizeChart) expect(BODY_WIDTH_UNITS * cmPerUnit(row.size)).toBeCloseTo(row.chest);
    expect(cmPerUnit("nope")).toBeGreaterThan(0);
  });

  it("checks a picture's sharpness on the chosen size", () => {
    expect(teeDpi(0.1, "2-3")).toBeGreaterThan(teeDpi(0.1, "12-14"));
    expect(teeDpi(0.5, "6-7")).toBe(Math.round(2.54 / (0.5 * cmPerUnit("6-7"))));
  });

  it("puts new layers on the chest", () => {
    const box = chestBox("front");
    expect(partAt("front", centre([box, { x: box.x + box.width, y: box.y + box.height }]))).toBe("front");
    expect(box.width * cmPerUnit("6-7")).toBeGreaterThan(18);
  });
});

describe("print files", () => {
  it("prints at 300 DPI, less for very big prints, never under 150", () => {
    expect(printDpiFor(25, 30)).toBe(300);
    const big = printDpiFor(44, 61);
    expect(big).toBeLessThan(300);
    const px = placementPx({ x: 0, y: 0, width: 44, height: 61, dpi: big });
    expect(px.width * px.height).toBeLessThanOrEqual(MAX_PRINT_PIXELS);
    expect(printDpiFor(500, 500)).toBe(150);
  });

  it("finds the inked parts from a small render, boxed in each part's own frame", () => {
    const l = viewLayout("front");
    const unitsPerPx = 4;
    const w = Math.ceil(l.width / unitsPerPx);
    const h = Math.ceil(l.height / unitsPerPx);
    const rgba = new Uint8ClampedArray(w * h * 4);
    // A dot on the chest and one on the left sleeve.
    const dot = (p: { x: number; y: number }) => {
      const px = Math.floor(p.x / unitsPerPx);
      const py = Math.floor(p.y / unitsPerPx);
      for (let y = py - 2; y <= py + 2; y++) for (let x = px - 2; x <= px + 2; x++) rgba[(y * w + x) * 4 + 3] = 255;
    };
    const chest = chestBox("front");
    dot({ x: chest.x + chest.width / 2, y: chest.y + chest.height / 2 });
    dot(centre(partLayout("leftSleeve").piece));
    const ink = measureInk("front", rgba, w, h, unitsPerPx);
    expect(Object.keys(ink).sort()).toEqual(["front", "leftSleeve"]);
    expect(ink.front!.width).toBeGreaterThan(15);
    expect(ink.front!.width).toBeLessThan(40);
    // The chest print starts below the neckline, around the middle.
    expect(ink.front!.y).toBeGreaterThan(0);
    expect(Math.abs(ink.front!.x + ink.front!.width / 2)).toBeLessThan(6);

    const placement = placementFor(ink.front!, "6-7");
    expect(placementFits("front", "6-7", placement)).toBe(true);
    // The print transform puts the inked box at the file's corners.
    const m = printTransform("front", placement, "6-7");
    const toView = invert(partLayout("front").toLocal);
    const topLeft = apply(m, apply(toView, { x: ink.front!.x, y: ink.front!.y }));
    expect(topLeft.x).toBeCloseTo(0, 0);
    expect(topLeft.y).toBeCloseTo(0, 0);
    const px = placementPx(placement);
    const bottomRight = apply(m, apply(toView, { x: ink.front!.x + ink.front!.width, y: ink.front!.y + ink.front!.height }));
    expect(bottomRight.x).toBeCloseTo(px.width, -1);
    expect(bottomRight.y).toBeCloseTo(px.height, -1);
  });

  it("refuses placements off the piece", () => {
    const ok = { x: -5, y: 2, width: 10, height: 10, dpi: 300 };
    expect(placementFits("front", "6-7", ok)).toBe(true);
    expect(placementFits("front", "6-7", { ...ok, y: 50 })).toBe(false);
    expect(placementFits("leftSleeve", "6-7", { ...ok, width: 40 })).toBe(false);
    expect(placementFits("front", "6-7", { ...ok, dpi: 400 })).toBe(false);
  });

  it("prices a sleeve once, whichever half prints", () => {
    expect(areasOf(["leftSleeveBack", "front", "leftSleeve", "rightSleeveBack"])).toEqual(["front", "leftSleeve", "rightSleeve"]);
    const prices = { printPrice: 20000, secondSidePrice: 8000, sleevePrice: 5000 };
    expect(customPrintPrice(areasOf(["front", "leftSleeve", "leftSleeveBack"]), prices)).toBe(25000);
    expect(customPrintPrice(areasOf(["front", "back"]), prices)).toBe(28000);
  });
});

describe("round the tee", () => {
  const wrap = (from: "front" | "back", part: string) => wrapsInto(from === "front" ? "back" : "front").find((w) => w.from === from && w.part === part)!;

  it("carries art over the top of a sleeve onto its other half, exactly (same fabric)", () => {
    for (const [front, back] of [["leftSleeve", "leftSleeveBack"], ["rightSleeve", "rightSleeveBack"]] as const) {
      const l = partLayout(front);
      const toView = invert(l.toLocal);
      // Just past the fold, a little down from the shoulder (the half lies on one side of x = 0 in its own frame).
      const inside = l.local.reduce((s, p) => s + p.x, 0) < 0 ? -1 : 1;
      const beyond = apply(toView, { x: -inside * 6, y: 40 });
      expect(partAt("front", beyond)).toBeNull();
      const w = wrap("front", back);
      const landed = apply(w.mat, beyond);
      expect(pointInPolygon(landed, partLayout(back).piece)).toBe(true);
      // Same spot on the fabric either way.
      const uv1 = apply(l.toTexture, beyond);
      const uv2 = apply(partLayout(back).toTexture, landed);
      expect(uv2.x).toBeCloseTo(uv1.x, 9);
      expect(uv2.y).toBeCloseTo(uv1.y, 9);
      // And back again.
      const home = apply(wrap("back", front).mat, landed);
      expect(home.x).toBeCloseTo(beyond.x, 6);
    }
  });

  it("carries art round a side seam onto the back, from the matching seam", () => {
    const f = viewLayout("front");
    const [under, hem] = f.seams.right;
    // Just outside the wearer's left side seam, half way down.
    const beyond = { x: (under.x + hem.x) / 2 + 8, y: (under.y + hem.y) / 2 };
    expect(partAt("front", beyond)).toBeNull();
    const landed = apply(wrap("front", "back").mat, beyond);
    expect(pointInPolygon(landed, partLayout("back").piece)).toBe(true);
    // On the back that's the wearer's left: your left as you look at the back.
    expect(landed.x).toBeLessThan(viewLayout("back").width / 2);
    // A point on the front's chest never lands on the back.
    const chest = chestBox("front");
    const fromChest = apply(wrap("front", "back").mat, { x: chest.x + chest.width / 2, y: chest.y });
    expect(pointInPolygon(fromChest, partLayout("back").piece)).toBe(false);
  });

  it("has a wrap for each sleeve half and each side seam, both ways", () => {
    expect(wrapsInto("back").map((w) => w.part).sort()).toEqual(["back", "back", "leftSleeveBack", "rightSleeveBack"]);
    expect(wrapsInto("front").map((w) => w.part).sort()).toEqual(["front", "front", "leftSleeve", "rightSleeve"]);
  });
});
