import { describe, expect, it } from "vitest";
import { TEE_COLLAR, TEE_PATH } from "@/components/ui/TeeShape";
import { clampZoom, dragTurn, normalizeAngle, printAreaWorld, shortestTurn, teePathCommands, VIEW_ANGLES, viewAt, ZOOM } from "@/lib/tee-3d";

describe("teePathCommands", () => {
  it("turns the tee outline into world units, centred, y up", () => {
    const cmds = teePathCommands(TEE_PATH);
    expect(cmds[0]).toEqual({ op: "M", x: expect.closeTo(-0.75, 5), y: expect.closeTo(1.88, 5) });
    expect(cmds.at(-1)).toEqual({ op: "Z" });
    // Hem corners: drawing y 408 is near the bottom, so negative in world units.
    expect(cmds).toContainEqual({ op: "L", x: 1, y: expect.closeTo(-1.98, 5) });
    const q = cmds.find((c) => c.op === "Q");
    expect(q).toEqual({ op: "Q", cx: expect.closeTo(0, 5), cy: expect.closeTo(1.68, 5), x: expect.closeTo(0.35, 5), y: expect.closeTo(2, 5) });
  });

  it("reads the collar too and refuses commands it can't draw", () => {
    expect(teePathCommands(TEE_COLLAR).map((c) => c.op)).toEqual(["M", "Q"]);
    expect(() => teePathCommands("M0 0 C1 1 2 2 3 3")).toThrow(/Unsupported/);
  });
});

describe("print area in 3D", () => {
  it("sits where the 2D print area is", () => {
    const a = printAreaWorld();
    expect(a.x).toBeCloseTo(0);
    expect(a.y).toBeCloseTo(0.01);
    expect(a.width).toBeCloseTo(1.66);
    expect(a.height).toBeCloseTo(2);
  });
});

describe("turning the tee", () => {
  it("keeps angles in 0–360 and turns the short way round", () => {
    expect(normalizeAngle(-45)).toBe(315);
    expect(normalizeAngle(725)).toBe(5);
    expect(shortestTurn(350, 10)).toBe(20);
    expect(shortestTurn(10, 350)).toBe(-20);
    expect(shortestTurn(0, 180)).toBe(180);
  });

  it("turns one and a half times across the full width when dragged", () => {
    expect(dragTurn(520, 520)).toBe(540);
    expect(dragTurn(-52, 520)).toBe(-54);
    expect(dragTurn(10, 0)).toBe(0);
  });

  it("matches the quick-turn buttons", () => {
    expect(VIEW_ANGLES.map((v) => v.id)).toEqual(["front", "threeQuarterLeft", "side", "back", "threeQuarterRight"]);
    expect(viewAt(180.4)).toBe("back");
    expect(viewAt(-45)).toBe("threeQuarterLeft");
    expect(viewAt(359.5)).toBe("front");
    expect(viewAt(120)).toBeNull();
  });

  it("keeps the zoom in range", () => {
    expect(clampZoom(ZOOM.max + 0.2)).toBe(ZOOM.max);
    expect(clampZoom(ZOOM.min - 0.2)).toBe(ZOOM.min);
    expect(clampZoom(1 + 0.2 + 0.2)).toBe(1.4);
  });
});
