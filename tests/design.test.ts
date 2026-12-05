import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkScene, expiredDesigns, MAX_OBJECTS_PER_SIDE, planDesignFiles, printSidesOf, resolveScene } from "@/lib/design";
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
    expect(planDesignFiles(ID, ["front"], ["png", "jpeg"]).map((f) => `${f.bucket}/${f.path} ${f.contentType}`)).toEqual([
      `print-files/${ID}/front.png image/png`,
      `uploads/${ID}/preview.jpg image/jpeg`,
      `uploads/${ID}/assets/0.png image/png`,
      `uploads/${ID}/assets/1.jpg image/jpeg`,
    ]);
  });
});

describe("checkScene", () => {
  it("accepts layers that use this design's assets and prints the visible sides", () => {
    const scene = { sides: { front: { objects: [img(0), text()] }, back: { objects: [img(1, false)] } } };
    expect(checkScene(scene, 2, ["front"])).toEqual({ ok: true, scene });
    expect(printSidesOf(scene)).toEqual(["front"]);
  });

  it("refuses pictures that aren't this design's uploads", () => {
    const bad = (src: string) => checkScene({ sides: { front: { objects: [{ type: "Image", src }] } } }, 1, ["front"]);
    expect(bad("https://example.com/x.png")).toEqual({ ok: false, problem: "bad_asset" });
    expect(bad("data:image/png;base64,AAAA")).toEqual({ ok: false, problem: "bad_asset" });
    expect(bad("asset:1")).toEqual({ ok: false, problem: "bad_asset" });
  });

  it("refuses unknown layer types, sides and shapes", () => {
    expect(checkScene({ sides: { front: { objects: [{ type: "Group" }] } } }, 0, ["front"])).toMatchObject({ problem: "bad_scene" });
    expect(checkScene({ sides: { sleeve: { objects: [text()] } } }, 0, ["front"])).toMatchObject({ problem: "bad_scene" });
    expect(checkScene({ sides: { front: { objects: [{ ...text(), src: "x" }] } } }, 0, ["front"])).toMatchObject({ problem: "bad_scene" });
    expect(checkScene(null, 0, ["front"])).toMatchObject({ problem: "bad_scene" });
  });

  it("checks size, layer count, emptiness and that print files match the visible sides", () => {
    expect(checkScene({ sides: { front: { objects: [{ ...text(), text: "x".repeat(250_000) }] } } }, 0, ["front"])).toMatchObject({ problem: "too_big" });
    expect(checkScene({ sides: { front: { objects: Array.from({ length: MAX_OBJECTS_PER_SIDE + 1 }, () => text()) } } }, 0, ["front"])).toMatchObject({
      problem: "too_many_layers",
    });
    expect(checkScene({ sides: { front: { objects: [text(false)] } } }, 0, [])).toMatchObject({ problem: "empty" });
    expect(checkScene({ sides: { front: { objects: [text()] } } }, 0, ["front", "back"])).toMatchObject({ problem: "sides_mismatch" });
    expect(checkScene({ sides: { front: { objects: [text()] }, back: { objects: [text()] } } }, 0, ["back", "front"])).toMatchObject({ ok: true });
  });

  it("knows the sleeves", () => {
    const scene = { sides: { front: { objects: [text()] }, leftSleeve: { objects: [text()] }, rightSleeve: { objects: [text(false)] } } };
    expect(checkScene(scene, 0, ["leftSleeve", "front"])).toEqual({ ok: true, scene });
    expect(printSidesOf(scene)).toEqual(["front", "leftSleeve"]);
    expect(checkScene(scene, 0, ["front"])).toMatchObject({ problem: "sides_mismatch" });
  });
});

describe("resolveScene", () => {
  it("swaps asset references for URLs and asks for CORS images", () => {
    const out = resolveScene({ sides: { front: { objects: [img(1), text()] } } }, ["u0", "u1"]);
    expect(out.sides.front!.objects).toEqual([{ type: "Image", src: "u1", visible: true, crossOrigin: "anonymous" }, text()]);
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
