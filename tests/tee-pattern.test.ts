import { describe, expect, it } from "vitest";
import { customPrintPrice } from "@/lib/custom-tee";
import { sizeChart } from "@/lib/size-guide";
import {
  apply,
  areasOf,
  bodyWidthUnits,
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
  STUDIO_VIEWS,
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
      const l = viewLayout("tee", view);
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
      expect(l.width).toBeGreaterThan(bounds(partLayout("tee", view).outline).width * 1.4);
      expect(l.height / l.width).toBeGreaterThan(0.75);
    }
  });

  it("puts the wearer's left sleeve on your right from the front and on your left from the back", () => {
    const mid = viewLayout("tee", "front").width / 2;
    expect(centre(partLayout("tee", "leftSleeve").outline).x).toBeGreaterThan(mid);
    expect(centre(partLayout("tee", "rightSleeve").outline).x).toBeLessThan(mid);
    const backMid = viewLayout("tee", "back").width / 2;
    expect(centre(partLayout("tee", "leftSleeveBack").outline).x).toBeLessThan(backMid);
    expect(partView("leftSleeveBack")).toBe("back");
  });

  it("finds the part under a point, and nothing off the tee", () => {
    expect(partAt("tee", "front", centre(partLayout("tee", "front").piece))).toBe("front");
    expect(partAt("tee", "front", centre(partLayout("tee", "leftSleeve").piece))).toBe("leftSleeve");
    expect(partAt("tee", "front", { x: 1, y: viewLayout("tee", "front").height - 1 })).toBeNull();
  });

  it("maps the flat tee to the 3D tee's texture and back", () => {
    for (const part of PRINT_PARTS) {
      const l = partLayout("tee", part);
      const c = centre(l.piece);
      const p = pointInPolygon(c, l.piece) ? c : l.piece[0];
      const uv = apply(l.toTexture, p);
      expect(uv.x).toBeGreaterThanOrEqual(0);
      expect(uv.x).toBeLessThanOrEqual(1);
      if (!pointInPolygon(c, l.piece)) continue;
      expect(fromTexture("tee", uv)).toMatchObject({ view: partView(part), part, point: { x: expect.closeTo(c.x, 6), y: expect.closeTo(c.y, 6) } });
    }
    // Back and front of the body sit on their own pieces of the texture.
    const u = (part: "front" | "back") => apply(partLayout("tee", part).toTexture, centre(partLayout("tee", part).piece)).x;
    const piece = (name: keyof typeof TEE_PATTERN) => bounds(TEE_PATTERN[name].outline.map(([x, y]) => ({ x, y })));
    expect(u("front")).toBeGreaterThan(piece("front").x);
    expect(u("back")).toBeLessThan(piece("back").x + piece("back").width);
    expect(fromTexture("tee", { x: 0.999, y: 0.999 })).toBeNull();
  });
});

describe("sizes", () => {
  it("makes the front as wide as the size chart's chest", () => {
    for (const row of sizeChart) expect(bodyWidthUnits("tee") * cmPerUnit("tee", row.size)).toBeCloseTo(row.chest);
    expect(cmPerUnit("tee", "nope")).toBeGreaterThan(0);
  });

  it("checks a picture's sharpness on the chosen size", () => {
    expect(teeDpi("tee", 0.1, "2-3")).toBeGreaterThan(teeDpi("tee", 0.1, "12-14"));
    expect(teeDpi("tee", 0.5, "6-7")).toBe(Math.round(2.54 / (0.5 * cmPerUnit("tee", "6-7"))));
  });

  it("puts new layers on the chest", () => {
    const box = chestBox("tee", "front");
    expect(partAt("tee", "front", centre([box, { x: box.x + box.width, y: box.y + box.height }]))).toBe("front");
    expect(box.width * cmPerUnit("tee", "6-7")).toBeGreaterThan(18);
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
    const l = viewLayout("tee", "front");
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
    const chest = chestBox("tee", "front");
    dot({ x: chest.x + chest.width / 2, y: chest.y + chest.height / 2 });
    dot(centre(partLayout("tee", "leftSleeve").piece));
    const ink = measureInk("tee", "front", rgba, w, h, unitsPerPx);
    expect(Object.keys(ink).sort()).toEqual(["front", "leftSleeve"]);
    expect(ink.front!.width).toBeGreaterThan(15);
    expect(ink.front!.width).toBeLessThan(40);
    // The chest print starts below the neckline, around the middle.
    expect(ink.front!.y).toBeGreaterThan(0);
    expect(Math.abs(ink.front!.x + ink.front!.width / 2)).toBeLessThan(6);

    const placement = placementFor("tee", ink.front!, "6-7");
    expect(placementFits("tee", "front", "6-7", placement)).toBe(true);
    // The print transform puts the inked box at the file's corners.
    const m = printTransform("tee", "front", placement, "6-7");
    const toView = invert(partLayout("tee", "front").toLocal);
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
    expect(placementFits("tee", "front", "6-7", ok)).toBe(true);
    expect(placementFits("tee", "front", "6-7", { ...ok, y: 50 })).toBe(false);
    expect(placementFits("tee", "leftSleeve", "6-7", { ...ok, width: 40 })).toBe(false);
    expect(placementFits("tee", "front", "6-7", { ...ok, dpi: 400 })).toBe(false);
  });

  it("prices a sleeve once, whichever half prints", () => {
    expect(areasOf(["leftSleeveBack", "front", "leftSleeve", "rightSleeveBack"])).toEqual(["front", "leftSleeve", "rightSleeve"]);
    const prices = { printPrice: 20000, secondSidePrice: 8000, sleevePrice: 5000 };
    expect(customPrintPrice(areasOf(["front", "leftSleeve", "leftSleeveBack"]), prices)).toBe(25000);
    expect(customPrintPrice(areasOf(["front", "back"]), prices)).toBe(28000);
  });
});

describe("round the tee", () => {
  const wrap = (from: "front" | "back", part: string) => wrapsInto("tee", from === "front" ? "back" : "front").find((w) => w.from === from && w.part === part)!;

  it("carries art over the top of a sleeve onto its other half, exactly (same fabric)", () => {
    for (const [front, back] of [["leftSleeve", "leftSleeveBack"], ["rightSleeve", "rightSleeveBack"]] as const) {
      const l = partLayout("tee", front);
      const toView = invert(l.toLocal);
      // Just past the fold, a little down from the shoulder (the half lies on one side of x = 0 in its own frame).
      const inside = l.local.reduce((s, p) => s + p.x, 0) < 0 ? -1 : 1;
      const beyond = apply(toView, { x: -inside * 6, y: 40 });
      expect(partAt("tee", "front", beyond)).toBeNull();
      const w = wrap("front", back);
      const landed = apply(w.mat, beyond);
      expect(pointInPolygon(landed, partLayout("tee", back).piece)).toBe(true);
      // Same spot on the fabric either way.
      const uv1 = apply(l.toTexture, beyond);
      const uv2 = apply(partLayout("tee", back).toTexture, landed);
      expect(uv2.x).toBeCloseTo(uv1.x, 9);
      expect(uv2.y).toBeCloseTo(uv1.y, 9);
      // And back again.
      const home = apply(wrap("back", front).mat, landed);
      expect(home.x).toBeCloseTo(beyond.x, 6);
    }
  });

  it("carries art round a side seam onto the back, from the matching seam", () => {
    const f = viewLayout("tee", "front");
    const [under, hem] = f.seams.right;
    // Just outside the wearer's left side seam, half way down.
    const beyond = { x: (under.x + hem.x) / 2 + 8, y: (under.y + hem.y) / 2 };
    expect(partAt("tee", "front", beyond)).toBeNull();
    const landed = apply(wrap("front", "back").mat, beyond);
    expect(pointInPolygon(landed, partLayout("tee", "back").piece)).toBe(true);
    // On the back that's the wearer's left: your left as you look at the back.
    expect(landed.x).toBeLessThan(viewLayout("tee", "back").width / 2);
    // A point on the front's chest never lands on the back.
    const chest = chestBox("tee", "front");
    const fromChest = apply(wrap("front", "back").mat, { x: chest.x + chest.width / 2, y: chest.y });
    expect(pointInPolygon(fromChest, partLayout("tee", "back").piece)).toBe(false);
  });

  it("has a wrap for each sleeve half and each side seam, both ways", () => {
    expect(wrapsInto("tee", "back").map((w) => w.part).sort()).toEqual(["back", "back", "leftSleeveBack", "rightSleeveBack"]);
    expect(wrapsInto("tee", "front").map((w) => w.part).sort()).toEqual(["front", "front", "leftSleeve", "rightSleeve"]);
  });
});

describe.each(["hoodie", "sweatshirt"] as const)("the %s", (g) => {
  it("lays out each side with the body and that side's sleeve halves, bands plain, a hoodie's hood on the back", () => {
    for (const view of STUDIO_VIEWS) {
      const l = viewLayout(g, view);
      expect(l.parts.map((p) => p.part).sort()).toEqual((view === "front" ? ["front", "leftSleeve", "rightSleeve"] : ["back", "leftSleeveBack", "rightSleeveBack"]).sort());
      expect(l.trims.some((t) => t.kind === "band")).toBe(true);
    }
    expect(viewLayout(g, "back").trims.some((t) => t.kind === "hood")).toBe(g === "hoodie");
    if (g !== "hoodie") return;
    // The chest box sits below the hood on the back.
    const hood = viewLayout(g, "back").trims.filter((t) => t.kind === "hood").flatMap((t) => t.outline);
    const box = chestBox(g, "back");
    const mid = box.x + box.width / 2;
    expect(box.y).toBeGreaterThan(Math.max(...hood.filter((p) => Math.abs(p.x - mid) < 20).map((p) => p.y)));
  });

  it("maps each side to its own half of the texture and back", () => {
    for (const view of STUDIO_VIEWS) {
      const l = viewLayout(g, view);
      for (const part of l.parts) {
        const b = bounds(part.outline);
        const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        if (partAt(g, view, p) !== part.part) continue;
        const uv = apply(partLayout(g, part.part).toTexture, p);
        expect(view === "front" ? uv.x < 0.5 : uv.x > 0.5).toBe(true);
        const back = fromTexture(g, uv)!;
        expect(back.view).toBe(view);
        expect(back.point.x).toBeCloseTo(p.x, 6);
        expect(back.point.y).toBeCloseTo(p.y, 6);
      }
    }
  });

  it("sizes prints from the chest like the tee, and carries art round the side seams only", () => {
    expect(cmPerUnit(g, "6-7") * bodyWidthUnits(g)).toBeCloseTo(cmPerUnit("tee", "6-7") * bodyWidthUnits("tee"), 6);
    for (const view of STUDIO_VIEWS) expect(wrapsInto(g, view).map((w) => w.part)).toEqual([view === "front" ? "front" : "back", view === "front" ? "front" : "back"]);
  });
});
