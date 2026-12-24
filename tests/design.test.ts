import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  garmentOf, checkScene, expiredDesigns, MAX_OBJECTS_PER_SIDE, planDesignFiles, printPartsOf, printSidesOf, resolveScene, toTeeScene } from "@/lib/design";
import { chestBox, cmPerUnit } from "@/lib/tee-pattern";
import { crc32, readPngDpi, readPngSize, setPngDpi } from "@/lib/png";

/** A real, minimal RGBA PNG of the given size. */
function png(width: number, height: number) {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set([...type].map((c) => c.charCodeAt(0)), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, width);
  new DataView(ihdr.buffer).setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array(height * (1 + width * 4));
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

describe("PNG helpers", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("reads the size from the first 33 bytes", () => {
    expect(readPngSize(png(2953, 3))?.width).toBe(2953);
    expect(readPngSize(png(5, 7).subarray(0, 33))).toEqual({ width: 5, height: 7 });
    expect(readPngSize(new TextEncoder().encode("GIF89a not a png at all, really"))).toBeNull();
  });

  it("adds a 300 DPI pHYs chunk with a valid CRC after the header", () => {
    const before = png(4, 4);
    expect(readPngDpi(before)).toBeNull();
    const after = setPngDpi(before, 300);
    expect(after.length).toBe(before.length + 21);
    expect(readPngDpi(after)).toBe(300);
    expect(readPngSize(after)).toEqual({ width: 4, height: 4 });
    const chunk = after.subarray(33, 54);
    expect(String.fromCharCode(...chunk.subarray(4, 8))).toBe("pHYs");
    expect(new DataView(chunk.buffer, chunk.byteOffset).getUint32(17)).toBe(crc32(chunk.subarray(4, 17)));
  });
});

const ID = "0b6c1f7e-1111-4000-8000-000000000001";
const text = (visible = true) => ({ type: "IText", text: "Yassin", visible });
const img = (n: number, visible = true) => ({ type: "Image", src: `asset:${n}`, visible });

describe("planDesignFiles", () => {
  it("puts prints in print-files and the preview and pictures in uploads, under the design id", () => {
    expect(planDesignFiles(ID, ["front", "leftSleeveBack"], ["png", "jpeg"]).map((f) => `${f.bucket}/${f.path} ${f.contentType}`)).toEqual([
      `print-files/${ID}/front.png image/png`,
      `print-files/${ID}/leftSleeveBack.png image/png`,
      `uploads/${ID}/preview.jpg image/jpeg`,
      `uploads/${ID}/assets/0.png image/png`,
      `uploads/${ID}/assets/1.jpg image/jpeg`,
    ]);
  });

  it("reads print parts back from print_paths, old areas included", () => {
    expect(printPartsOf({ back: "b", front: "f", rightSleeveBack: "r", other: "x" })).toEqual(["front", "back", "rightSleeveBack"]);
    expect(printPartsOf(null)).toEqual([]);
  });
});

describe("checkScene", () => {
  const SIZE = "6-7";
  const chest = { x: -10, y: 3, width: 20, height: 18, dpi: 300 };
  const sleeve = { x: -4, y: 1, width: 4, height: 4, dpi: 300 };
  const tee = (sides: object, prints: object = { front: chest }) => ({ layout: "tee", sides, prints });

  it("accepts layers that use this design's assets and a placement for each print file", () => {
    const scene = tee({ front: { objects: [img(0), text()] }, back: { objects: [img(1, false)] } });
    expect(checkScene(scene, 2, ["front"], SIZE)).toEqual({ ok: true, scene: { ...scene, garment: "tee" } });
    expect(printSidesOf(scene as never)).toEqual(["front"]);
  });

  it("keeps the garment, a tee when none is given, and refuses unknown ones", () => {
    const front = { front: { objects: [text()] } };
    expect(checkScene({ ...tee(front), garment: "hoodie" }, 0, ["front"], SIZE)).toMatchObject({ ok: true, scene: { garment: "hoodie" } });
    expect(checkScene({ ...tee(front), garment: "cape" }, 0, ["front"], SIZE)).toEqual({ ok: false, problem: "bad_scene" });
    expect(garmentOf({})).toBe("tee");
    expect(garmentOf({ garment: "hoodie" })).toBe("hoodie");
  });

  it("refuses pictures that aren't this design's uploads", () => {
    const bad = (src: string) => checkScene(tee({ front: { objects: [{ type: "Image", src }] } }), 1, ["front"], SIZE);
    expect(bad("https://example.com/x.png")).toEqual({ ok: false, problem: "bad_asset" });
    expect(bad("data:image/png;base64,AAAA")).toEqual({ ok: false, problem: "bad_asset" });
    expect(bad("asset:1")).toEqual({ ok: false, problem: "bad_asset" });
  });

  it("refuses unknown layer types, sides and shapes, and old four-area scenes", () => {
    expect(checkScene(tee({ front: { objects: [{ type: "Group" }] } }), 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    expect(checkScene(tee({ leftSleeve: { objects: [text()] } }), 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    expect(checkScene(tee({ front: { objects: [{ ...text(), src: "x" }] } }), 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    expect(checkScene({ sides: { front: { objects: [text()] } } }, 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    expect(checkScene(null, 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
  });

  it("checks size, layer count, emptiness and that placements match the print files", () => {
    expect(checkScene(tee({ front: { objects: [{ ...text(), text: "x".repeat(250_000) }] } }), 0, ["front"], SIZE)).toMatchObject({ problem: "too_big" });
    expect(checkScene(tee({ front: { objects: Array.from({ length: MAX_OBJECTS_PER_SIDE + 1 }, () => text()) } }), 0, ["front"], SIZE)).toMatchObject({
      problem: "too_many_layers",
    });
    expect(checkScene(tee({ front: { objects: [text(false)] } }), 0, [], SIZE)).toMatchObject({ problem: "empty" });
    expect(checkScene(tee({ front: { objects: [text()] } }), 0, ["front", "back"], SIZE)).toMatchObject({ problem: "sides_mismatch" });
    // A back print can come from front layers that carry on round a side seam.
    expect(checkScene(tee({ front: { objects: [text()] } }, { back: chest }), 0, ["back"], SIZE)).toMatchObject({ ok: true });
    expect(checkScene(tee({ front: { objects: [text()] }, back: { objects: [text()] } }, { front: chest, back: chest }), 0, ["back", "front"], SIZE)).toMatchObject({ ok: true });
  });

  it("keeps placements on their piece for the tee size, at a sensible resolution", () => {
    const front = { front: { objects: [text()] } };
    expect(checkScene(tee(front, { front: { ...chest, height: 60 } }), 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    expect(checkScene(tee(front, { front: { ...chest, dpi: 72 } }), 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    expect(checkScene(tee(front, { front: { ...chest, x: "1" } }), 0, ["front"], SIZE)).toMatchObject({ problem: "bad_scene" });
    // Fits the biggest size but not the smallest.
    const wide = { front: { ...chest, x: -20, width: 40 } };
    expect(checkScene(tee(front, wide), 0, ["front"], "12-14")).toMatchObject({ ok: true });
    expect(checkScene(tee(front, wide), 0, ["front"], "2-3")).toMatchObject({ problem: "bad_scene" });
  });

  it("knows each half of the sleeves", () => {
    const scene = tee({ front: { objects: [text()] }, back: { objects: [text()] } }, { leftSleeve: sleeve, rightSleeveBack: sleeve });
    expect(checkScene(scene, 0, ["rightSleeveBack", "leftSleeve"], SIZE)).toMatchObject({ ok: true });
    expect(checkScene(scene, 0, ["leftSleeve"], SIZE)).toMatchObject({ problem: "sides_mismatch" });
  });
});

describe("toTeeScene", () => {
  it("moves an old design's areas onto the whole tee at their real size", () => {
    const old = { sides: { front: { objects: [{ type: "IText", text: "Hi", left: 250, top: 0, scaleX: 1, scaleY: 1 }] }, leftSleeve: { objects: [text()] } } };
    const out = toTeeScene(old, "6-7");
    expect(out.layout).toBe("tee");
    const k = 1 / 20 / cmPerUnit("tee", "6-7");
    const box = chestBox("tee", "front");
    const moved = out.sides.front!.objects[0];
    // The old area's middle (250 units = 12.5 cm) lands on the middle of the chest.
    expect(moved.left).toBeCloseTo(box.x + box.width / 2);
    expect(moved.top).toBeCloseTo(box.y);
    expect(moved.scaleX).toBeCloseTo(k);
    // The sleeve's layers join the front view.
    expect(out.sides.front!.objects).toHaveLength(2);
    expect(toTeeScene(out, "6-7")).toBe(out);
  });
});

describe("resolveScene", () => {
  it("swaps asset references for URLs and asks for CORS images", () => {
    const out = resolveScene({ layout: "tee", sides: { front: { objects: [img(1), text()] } }, prints: {} }, ["u0", "u1"]);
    expect(out.sides.front!.objects).toEqual([{ type: "Image", src: "u1", visible: true, crossOrigin: "anonymous" }, text()]);
    expect(out.layout).toBe("tee");
  });
});

describe("expiredDesigns", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const row = (id: string, created: number, saved: boolean, status = "draft") => ({ id, created_at: daysAgo(created), saved_at: saved ? daysAgo(created) : null, status });

  it("removes old unordered drafts and stale unfinished uploads only", () => {
    const rows = [
      row("old-draft", 31, true),
      row("recent-draft", 10, true),
      row("ordered", 40, true),
      row("in-review", 40, true, "design_check"),
      row("unfinished", 2, false),
      row("uploading", 0.5, false),
    ];
    expect(expiredDesigns(rows, new Set(["ordered"]), now)).toEqual(["old-draft", "unfinished"]);
  });
});
