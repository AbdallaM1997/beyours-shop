import { describe, expect, it } from "vitest";
import { TEE_COLLAR, TEE_PATH } from "@/components/ui/TeeShape";
import { STUDIO_SIDES } from "@/lib/studio";
import {
  AREA_ANGLES,
  BODY,
  bodyPoint,
  clampZoom,
  dragTurn,
  neckPoint,
  normalizeAngle,
  pointToArea,
  printAreaWorld,
  projector,
  rayToArea,
  shortestTurn,
  SLEEVE,
  sleevePoint,
  teePathCommands,
  VIEW_ANGLES,
  viewAt,
  WORLD_PER_CM,
  ZOOM,
} from "@/lib/tee-3d";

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

describe("the tee's shape", () => {
  it("runs from the hem up over the shoulders to the neck, front scooped lower than the back", () => {
    expect(bodyPoint(0, 0).y).toBeCloseTo(BODY.hemY);
    const top = bodyPoint(Math.PI / 2, 1);
    const neck = neckPoint(Math.PI / 2);
    expect([top.x, top.y, top.z]).toEqual([expect.closeTo(neck.x, 6), expect.closeTo(neck.y, 6), expect.closeTo(neck.z, 6)]);
    expect(neckPoint(Math.PI / 2).y).toBeLessThan(neckPoint(-Math.PI / 2).y);
    // Front faces +z, the wearer's left is +x.
    expect(bodyPoint(Math.PI / 2, 0.4).z).toBeGreaterThan(0.4);
    expect(bodyPoint(0, 0.4).x).toBeGreaterThan(0.9);
  });

  it("angles the sleeves down and out, the left one on +x", () => {
    const left = sleevePoint("leftSleeve", 0, SLEEVE.length);
    const right = sleevePoint("rightSleeve", 0, SLEEVE.length);
    expect(left.x).toBeGreaterThan(1.3);
    expect(right.x).toBeCloseTo(-left.x);
    expect(left.y).toBeLessThan(SLEEVE.attach.y);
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
    expect(pointToArea("front", { x: 0, y: 0, z: -0.45 })).toBeNull();
    expect(pointToArea("back", { x: 0, y: 0, z: 0.45 })).toBeNull();
  });

  it("reads a point on the cloth as a place on the print, as seen from outside", () => {
    const chest = bodyPoint(Math.PI / 2, 0.55);
    const front = pointToArea("front", chest)!;
    expect(front.x).toBeCloseTo(250, 0);
    // On the back, the wearer's left (+x) is on your left as you look at it.
    const back = pointToArea("back", { x: 0.5, y: 0, z: -0.45 })!;
    expect(back.x).toBeLessThan(250);
    const frontRight = pointToArea("front", { x: 0.5, y: 0, z: 0.45 })!;
    expect(frontRight.x).toBeGreaterThan(250);
    // The top of the sleeve print is towards the shoulder.
    const pr = projector("leftSleeve");
    const nearShoulder = pointToArea("leftSleeve", { x: pr.centre.x + pr.up.x * 0.2, y: pr.centre.y + pr.up.y * 0.2, z: pr.centre.z })!;
    expect(nearShoulder.y).toBeLessThan(80);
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
