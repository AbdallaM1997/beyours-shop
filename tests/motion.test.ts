import { describe, expect, it } from "vitest";
import { arcPoints, burstOffsets, fitSquare } from "@/lib/motion";

describe("arcPoints", () => {
  it("starts and ends at the given points and hops above both", () => {
    const pts = arcPoints({ x: 100, y: 500 }, { x: 900, y: 40 }, 10);
    expect(pts).toHaveLength(11);
    expect(pts[0]).toEqual({ x: 100, y: 500 });
    expect(pts[10].x).toBeCloseTo(900);
    expect(pts[10].y).toBeCloseTo(40);
    // The curve's control point is above the higher end, so some point is above y = 40.
    expect(Math.min(...pts.map((p) => p.y))).toBeLessThan(40);
  });
  it("lifts at least 80 px on a short throw", () => {
    const pts = arcPoints({ x: 0, y: 100 }, { x: 10, y: 100 }, 20);
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(100 - 40, 0);
  });
});

describe("burstOffsets", () => {
  it("spreads pieces round a circle, every other one shorter", () => {
    const o = burstOffsets(4, 50);
    expect(o[0].x).toBeCloseTo(50);
    expect(o[1].y).toBeCloseTo(35);
    expect(o[2].x).toBeCloseTo(-50);
  });
});

describe("fitSquare", () => {
  it("fits a square inside the rectangle, centred, capped at max", () => {
    expect(fitSquare({ left: 0, top: 0, width: 600, height: 400 }, 220)).toEqual({ left: 190, top: 90, size: 220 });
    expect(fitSquare({ left: 10, top: 20, width: 100, height: 300 }, 220)).toEqual({ left: 10, top: 120, size: 100 });
  });
});
