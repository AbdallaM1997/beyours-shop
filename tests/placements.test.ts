import { describe, expect, it } from "vitest";
import { GARMENTS } from "@/lib/garments";
import { spotBox, VIEW_SPOTS } from "@/lib/placements";
import { backdropColor, BACKDROPS, hasWall, LIGHTS, patternOf, START_SCENE } from "@/lib/studio-scene";
import { partAt, STUDIO_VIEWS, viewLayout } from "@/lib/tee-pattern";

describe("one-tap places", () => {
  for (const g of GARMENTS)
    for (const view of STUDIO_VIEWS)
      for (const spot of VIEW_SPOTS[view])
        it(`${g} ${view} ${spot} lands on its own piece`, () => {
          const box = spotBox(g, view, spot);
          const part = partAt(g, view, box);
          const expected = spot === "leftSleeve" || spot === "rightSleeve" ? (view === "front" ? spot : `${spot}Back`) : view;
          expect(part).toBe(expected);
          expect(box.width).toBeGreaterThan(0);
          expect(box.height).toBeGreaterThan(0);
          expect(box.width).toBeLessThan(viewLayout(g, view).width);
        });

  it("puts the left chest logo on the wearer's left: your right as you look at the front", () => {
    expect(spotBox("tee", "front", "logo").x).toBeGreaterThan(spotBox("tee", "front", "chest").x);
  });

  it("turns with the tee's slanted sleeves, opposite ways on each side", () => {
    const left = spotBox("tee", "front", "leftSleeve").angle;
    const right = spotBox("tee", "front", "rightSleeve").angle;
    expect(Math.abs(left)).toBeGreaterThan(1);
    expect(Math.sign(left)).toBe(-Math.sign(right));
  });
});

describe("the 3D photo set", () => {
  it("starts plain, with the tee's true colours", () => {
    expect(hasWall(START_SCENE)).toBe(false);
  });
  it("has a wall for any colour, and for light that throws a pattern", () => {
    expect(hasWall({ backdrop: "sage", lighting: "studio" })).toBe(true);
    expect(LIGHTS.filter((l) => hasWall({ backdrop: "plain", lighting: l }))).toEqual(["window", "blinds", "leaves"]);
    expect(patternOf("sun")).toBeNull();
  });
  it("uses theme colours only", () => {
    for (const b of BACKDROPS) expect(backdropColor(b.id)).toMatch(/^var\(--color-/);
  });
});
