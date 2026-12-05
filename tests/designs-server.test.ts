import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let counts = { mine: 0, ip: 0 };
let designRow: Row | null = null;
let inserted: Row[] = [];
let updated: Row[] = [];
let deleted: string[] = [];
let stored: Record<string, Array<{ id: string | null; name: string; metadata: { size: number } }>> = {};
let head: Uint8Array = new Uint8Array();
let signError: string | null = null;

function designs() {
  let byIp = false;
  const q = {
    select: () => q,
    gte: () => q,
    eq: (column: string) => ((byIp = column === "ip_hash"), q),
    maybeSingle: async () => ({ data: designRow }),
    then: (resolve: (v: { count: number }) => void) => resolve({ count: byIp ? counts.ip : counts.mine }),
    insert: async (row: Row) => (inserted.push(row), { error: null }),
    update: (row: Row) => ({ eq: async () => (updated.push(row), { error: null }) }),
    delete: () => ({ eq: async (_c: string, id: string) => (deleted.push(id), { error: null }) }),
  };
  return q;
}

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => ({
    from: () => designs(),
    storage: {
      from: (bucket: string) => ({
        createSignedUploadUrl: async (path: string) => (signError ? { data: null, error: { message: signError } } : { data: { token: `tok:${bucket}/${path}` }, error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.test/${bucket}/${path}` } }),
        list: async (folder: string) => ({ data: stored[`${bucket}/${folder}`] ?? [] }),
      }),
    },
  }),
}));
vi.mock("@/server/session", () => ({ getUser: async () => null }));
vi.mock("@/server/visitor", () => ({ currentVisitorId: async () => null }));

const { startDesign, finishDesign } = await import("@/server/designs");
const { setPngDpi } = await import("@/lib/png");

const who = { userId: null, visitorId: "4b8e6a1c-0000-4000-8000-000000000001", ipHash: "abc" };
const input = { color: "pink" as const, size: "6-7", printParts: ["front" as const], assets: ["png" as const] };

/** PNG header bytes for a given size (enough for readPngSize). */
function pngHead(width: number, height: number) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return setPngDpi(b, 300);
}

beforeEach(() => {
  counts = { mine: 0, ip: 0 };
  inserted = [];
  updated = [];
  deleted = [];
  signError = null;
  head = pngHead(2953, 2362);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(head.slice(), { status: 206 })),
  );
});

describe("startDesign", () => {
  it("creates the design with planned paths and signs one upload per file", async () => {
    const res = await startDesign(who, input);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.uploads.map((u) => `${u.role} ${u.bucket}/${u.path}`)).toEqual([
      `print print-files/${res.id}/front.png`,
      `preview uploads/${res.id}/preview.jpg`,
      `asset uploads/${res.id}/assets/0.png`,
    ]);
    expect(res.uploads[0].token).toBe(`tok:print-files/${res.id}/front.png`);
    expect(inserted[0]).toMatchObject({
      id: res.id,
      owner_id: null,
      visitor_id: who.visitorId,
      ip_hash: "abc",
      color: "pink",
      print_paths: { front: `${res.id}/front.png` },
      preview_path: `${res.id}/preview.jpg`,
      asset_paths: [`${res.id}/assets/0.png`],
    });
  });

  it("stops at the daily limit per browser and per IP", async () => {
    counts = { mine: 20, ip: 0 };
    expect(await startDesign(who, input)).toEqual({ ok: false, reason: "rate_limited" });
    counts = { mine: 0, ip: 60 };
    expect(await startDesign(who, input)).toEqual({ ok: false, reason: "rate_limited" });
    expect(inserted).toHaveLength(0);
  });

  it("removes the row again if Storage won't sign", async () => {
    signError = "bucket missing";
    expect(await startDesign(who, input)).toEqual({ ok: false, reason: "error" });
    expect(deleted).toEqual([inserted[0].id]);
  });
});

describe("finishDesign", () => {
  const ID = "0b6c1f7e-1111-4000-8000-000000000001";
  // A 25 × 20 cm chest print at 300 DPI: 2953 × 2362 px.
  const placement = { x: -12.5, y: 4, width: 25, height: 20, dpi: 300 };
  const scene = { layout: "tee", sides: { front: { objects: [{ type: "Image", src: "asset:0" }, { type: "IText", text: "Yassin" }] } }, prints: { front: placement } };
  const file = (name: string) => ({ id: name, name, metadata: { size: 1234 } });

  beforeEach(() => {
    designRow = {
      id: ID,
      owner_id: null,
      visitor_id: who.visitorId,
      saved_at: null,
      size: "6-7",
      print_paths: { front: `${ID}/front.png` },
      preview_path: `${ID}/preview.jpg`,
      asset_paths: [`${ID}/assets/0.png`],
    };
    stored = {
      [`print-files/${ID}`]: [file("front.png")],
      [`uploads/${ID}`]: [file("preview.jpg"), { id: null, name: "assets", metadata: { size: 0 } }],
      [`uploads/${ID}/assets`]: [file("0.png")],
    };
  });

  it("checks the files and the print size, then stores the scene", async () => {
    expect(await finishDesign(who, ID, scene)).toEqual({ ok: true });
    expect(updated[0]).toMatchObject({ canvas_json: scene });
    expect(updated[0].saved_at).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(`https://storage.test/print-files/${ID}/front.png`, { headers: { Range: "bytes=0-63" }, cache: "no-store" });
  });

  it("only lets the same browser or customer finish, once", async () => {
    expect(await finishDesign({ ...who, visitorId: "someone-else" }, ID, scene)).toEqual({ ok: false, reason: "not_found" });
    designRow = { ...designRow!, saved_at: "2026-12-04T10:00:00Z" };
    expect(await finishDesign(who, ID, scene)).toEqual({ ok: false, reason: "not_found" });
    expect(updated).toHaveLength(0);
  });

  it("refuses when a file is missing or empty", async () => {
    stored[`uploads/${ID}/assets`] = [];
    expect(await finishDesign(who, ID, scene)).toEqual({ ok: false, reason: "missing_file" });
    stored[`uploads/${ID}/assets`] = [{ ...file("0.png"), metadata: { size: 0 } }];
    expect(await finishDesign(who, ID, scene)).toEqual({ ok: false, reason: "missing_file" });
  });

  it("refuses a print file that isn't its placement's size", async () => {
    head = pngHead(500, 600);
    expect(await finishDesign(who, ID, scene)).toEqual({ ok: false, reason: "bad_print" });
  });

  it("refuses a scene that points outside the design's files", async () => {
    const bad = { ...scene, sides: { front: { objects: [{ type: "Image", src: "https://evil.test/x.png" }] } } };
    expect(await finishDesign(who, ID, bad)).toEqual({ ok: false, reason: "bad_asset" });
  });

  it("refuses a placement off the tee for its size, or one without a print file", async () => {
    expect(await finishDesign(who, ID, { ...scene, prints: { front: { ...placement, y: 60 } } })).toEqual({ ok: false, reason: "bad_scene" });
    expect(await finishDesign(who, ID, { ...scene, prints: { front: placement, back: placement } })).toEqual({ ok: false, reason: "sides_mismatch" });
  });
});
