import { describe, expect, it } from "vitest";
import { clampZoom, dragTurn, modelToTee, normalizeAngle, shortestTurn, TEE_MODEL, VIEW_ANGLES, VIEW_FACING, viewAt, ZOOM } from "@/lib/tee-3d";

describe("the tee model", () => {
  it("stands from the hem to the neck, centred front to back", () => {
    expect(modelToTee({ x: 0, y: 100, z: 0 }).y).toBeCloseTo(-1.9);
    expect(modelToTee({ x: 0, y: 166, z: 0 }).y).toBeCloseTo(1.78);
    expect(modelToTee({ x: 17, y: 130, z: -1.05 })).toMatchObject({ x: expect.closeTo(0.95, 2), z: expect.closeTo(0) });
    expect(TEE_MODEL).toMatchObject({ url: "/models/tshirt.glb", collar: "FABRIC_2", label: "FABRIC_4" });
  });

  it("turns each side to the camera", () => {
    expect(VIEW_FACING).toEqual({ front: 0, back: 180 });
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
