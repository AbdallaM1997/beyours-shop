import { describe, expect, it } from "vitest";
import { STUDIO_SIDES } from "@/lib/studio";
import {
  AREA_ANGLES,
  clampZoom,
  dragTurn,
  modelToTee,
  normalizeAngle,
  pointToArea,
  printAreaWorld,
  projector,
  rayToArea,
  shortestTurn,
  TEE_MODEL,
  TEE_SHAPE,
  VIEW_ANGLES,
  viewAt,
  WORLD_PER_CM,
  ZOOM,
} from "@/lib/tee-3d";

describe("print area in 3D", () => {
  it("sits where the 2D print area is", () => {
    const a = printAreaWorld();
    expect(a.x).toBeCloseTo(0);
    expect(a.y).toBeCloseTo(0.01);
    expect(a.width).toBeCloseTo(1.66);
    expect(a.height).toBeCloseTo(2);
  });
});

describe("the tee model", () => {
  it("stands from the hem to the neck like the flat drawing, centred front to back", () => {
    expect(modelToTee({ x: 0, y: 100, z: 0 }).y).toBeCloseTo(TEE_SHAPE.hemY);
    expect(modelToTee({ x: 0, y: 166, z: 0 }).y).toBeCloseTo(TEE_SHAPE.neckY);
    expect(modelToTee({ x: 17, y: 130, z: -1.05 })).toMatchObject({ x: expect.closeTo(0.95, 2), z: expect.closeTo(0) });
    expect(TEE_MODEL.url).toBe("/models/tshirt.glb");
  });
});

describe("print areas on the 3D tee", () => {
  it("are as big as their print, in world units", () => {
    expect(projector("front")).toMatchObject({ width: expect.closeTo(1.66, 5), height: expect.closeTo(1.992, 3) });
    expect(projector("leftSleeve").width).toBeCloseTo(8 * WORLD_PER_CM);
  });

  it("map their own centre to the middle of the area, and the far side to nothing", () => {
    for (const side of STUDIO_SIDES) {
      const c = projector(side).centre;
      const at = pointToArea(side, c);
      expect(at).not.toBeNull();
    }
    expect(pointToArea("front", { x: 0, y: 0, z: TEE_SHAPE.backZ })).toBeNull();
    expect(pointToArea("back", { x: 0, y: 0, z: TEE_SHAPE.frontZ })).toBeNull();
  });

  it("reads a point on the cloth as a place on the print, as seen from outside", () => {
    const chest = { x: 0, y: 0.01, z: TEE_SHAPE.frontZ };
    const front = pointToArea("front", chest)!;
    expect(front.x).toBeCloseTo(250, 0);
    // On the back, the wearer's left (+x) is on your left as you look at it.
    const back = pointToArea("back", { x: 0.5, y: 0, z: TEE_SHAPE.backZ })!;
    expect(back.x).toBeLessThan(250);
    const frontRight = pointToArea("front", { x: 0.5, y: 0, z: TEE_SHAPE.frontZ })!;
    expect(frontRight.x).toBeGreaterThan(250);
    // The top of the sleeve print is towards the shoulder.
    const pr = projector("leftSleeve");
    const nearShoulder = pointToArea("leftSleeve", { x: pr.centre.x + pr.up.x * 0.2, y: pr.centre.y + pr.up.y * 0.2, z: pr.centre.z })!;
    expect(nearShoulder.y).toBeLessThan(80);
    // Sleeve prints face out from their own side, the shoulder end up; the right one mirrors the left.
    const right = projector("rightSleeve");
    expect(pr.normal.x).toBeGreaterThan(0.8);
    expect(pr.up.y).toBeGreaterThan(0.8);
    expect(right.centre).toEqual({ x: expect.closeTo(-pr.centre.x), y: expect.closeTo(pr.centre.y), z: expect.closeTo(pr.centre.z) });
    expect(pointToArea("leftSleeve", TEE_SHAPE.sleeveHem)).toBeNull();
  });

  it("follows a ray onto the print plane for dragging, even past the edge", () => {
    const at = rayToArea("front", { x: 0, y: 0.01, z: 10 }, { x: 0, y: 0, z: -1 })!;
    expect(at.x).toBeCloseTo(250);
    expect(at.y).toBeCloseTo(300, 0);
    expect(rayToArea("front", { x: 2, y: 0, z: 10 }, { x: 0, y: 0, z: -1 })!.x).toBeGreaterThan(500);
    expect(rayToArea("front", { x: 0, y: 0, z: 10 }, { x: 1, y: 0, z: 0 })).toBeNull();
  });

  it("turn each area to the camera", () => {
    expect(AREA_ANGLES).toEqual({ front: 0, back: 180, leftSleeve: 300, rightSleeve: 60 });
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
