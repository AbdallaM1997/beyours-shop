import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let usage = { mine: 0, ip: 0 };
let logged: Row[] = [];
const generateContent = vi.fn();
const checkRequest = vi.fn();
const checkImage = vi.fn();

/** Just enough of the Supabase query builder for usageToday and the cost log. */
function query() {
  let byIp = false;
  const q = {
    select: () => q,
    gte: () => q,
    is: () => q,
    eq: (column: string) => ((byIp = column === "ip_hash"), q),
    then: (resolve: (v: { count: number }) => void) => resolve({ count: byIp ? usage.ip : usage.mine }),
    insert: async (row: Row) => (logged.push(row), { error: null }),
  };
  return q;
}

vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({ from: () => query() }) }));
vi.mock("@/server/ai/client", () => ({ ai: () => ({ models: { generateContent } }), aiConfigured: () => true }));
vi.mock("@/server/ai/moderation", () => ({ checkRequest: (...a: unknown[]) => checkRequest(...a), checkImage: (...a: unknown[]) => checkImage(...a) }));

const { allowance, runStudioRequest, remainingFrom, OPTION_COUNT } = await import("@/server/ai/generate");

const who = { userId: null, visitorId: "4b8e6a1c-0000-4000-8000-000000000001", ipHash: "abc" };
const drawn = (data: string) => ({
  candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data } }] } }],
  usageMetadata: { promptTokenCount: 100 },
});

beforeEach(() => {
  usage = { mine: 0, ip: 0 };
  logged = [];
  generateContent.mockReset();
  checkRequest.mockReset().mockResolvedValue({ verdict: "ok", costUsd: 0.0001 });
  checkImage.mockReset().mockResolvedValue({ verdict: "ok", costUsd: 0.0002 });
  let n = 0;
  generateContent.mockImplementation(async () => drawn(`img${++n}`));
});

describe("remainingFrom", () => {
  it("takes the lower of the customer and IP allowance", () => {
    expect(remainingFrom({ mine: 1, ip: 0 }, false)).toBe(2);
    expect(remainingFrom({ mine: 1, ip: 0 }, true)).toBe(4);
    expect(remainingFrom({ mine: 0, ip: 28 }, false)).toBe(2);
    expect(remainingFrom({ mine: 12, ip: 0 }, true)).toBe(0);
  });
});

describe("allowance", () => {
  it("offers a login to guests only when it would give more tries", async () => {
    usage = { mine: 3, ip: 3 };
    expect(await allowance(who)).toEqual({ remaining: 0, limit: 3, loginHelps: true });
    expect(await allowance({ ...who, userId: "u1" })).toEqual({ remaining: 2, limit: 5, loginHelps: false });
    usage = { mine: 0, ip: 30 };
    expect(await allowance(who)).toEqual({ remaining: 0, limit: 3, loginHelps: false });
  });
});

describe("runStudioRequest", () => {
  it("draws 4 options with the brand prompt, checks each and logs the cost", async () => {
    const res = await runStudioRequest({ mode: "generate", prompt: " a happy  dinosaur ", style: "pixel", who });

    expect(res).toEqual({ ok: true, images: ["img1", "img2", "img3", "img4"].map((data) => ({ mimeType: "image/png", data })), remaining: 2 });
    expect(generateContent).toHaveBeenCalledTimes(OPTION_COUNT);
    const sent = generateContent.mock.calls[0][0];
    expect(sent.contents[0].parts[0].text).toContain("thick black outline");
    expect(sent.contents[0].parts[0].text).toContain("a happy dinosaur");
    expect(sent.config.imageConfig).toEqual({ aspectRatio: "1:1", imageSize: "512" });
    expect(checkImage).toHaveBeenCalledTimes(4);

    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ visitor_id: who.visitorId, user_id: null, ip_hash: "abc", kind: "generate", images: 4, reason: null, blocked: false });
    // 0.0001 request check + 4 × $0.045 + 400 input tokens + 4 × 0.0002 image checks
    expect(logged[0].cost_usd).toBe(0.1811);
  });

  it("stops at the daily limit without calling any model", async () => {
    usage = { mine: 3, ip: 3 };
    expect(await runStudioRequest({ mode: "generate", prompt: "rocket", who })).toEqual({ ok: false, reason: "rate_limited", remaining: 0 });
    usage = { mine: 0, ip: 30 };
    expect(await runStudioRequest({ mode: "generate", prompt: "rocket", who })).toMatchObject({ reason: "rate_limited" });
    expect(checkRequest).not.toHaveBeenCalled();
    expect(generateContent).not.toHaveBeenCalled();
    expect(logged).toHaveLength(0);
  });

  it("blocks known characters with the word guard before any model call", async () => {
    const res = await runStudioRequest({ mode: "generate", prompt: "Spiderman on a bike", who });
    expect(res).toEqual({ ok: false, reason: "brand_or_character", remaining: 3 });
    expect(checkRequest).not.toHaveBeenCalled();
    expect(logged).toHaveLength(0);
  });

  it("logs a request the safety model refuses and draws nothing", async () => {
    checkRequest.mockResolvedValue({ verdict: "brand_or_character", costUsd: 0.0001 });
    const res = await runStudioRequest({ mode: "generate", prompt: "a famous yellow mouse with red cheeks", who });
    expect(res).toEqual({ ok: false, reason: "brand_or_character", remaining: 3 });
    expect(generateContent).not.toHaveBeenCalled();
    expect(logged[0]).toMatchObject({ images: 0, reason: "brand_or_character", blocked: true, cost_usd: 0.0001 });
  });

  it("drops unsafe drawings and fails when none are safe, without using a try", async () => {
    checkImage.mockResolvedValueOnce({ verdict: "unsafe", costUsd: 0 }).mockResolvedValue({ verdict: "ok", costUsd: 0 });
    const some = await runStudioRequest({ mode: "generate", prompt: "a robot", who });
    expect(some.ok && some.images.map((i) => i.data)).toEqual(["img2", "img3", "img4"]);

    checkImage.mockResolvedValue({ verdict: "unsafe", costUsd: 0 });
    const none = await runStudioRequest({ mode: "generate", prompt: "a robot", who });
    expect(none).toEqual({ ok: false, reason: "unsafe_result", remaining: 3 });
    expect(logged[1]).toMatchObject({ images: 0, reason: "unsafe_result", blocked: true });
  });

  it("reports no_image when the model returns no picture", async () => {
    generateContent.mockResolvedValue({ candidates: [{ content: { parts: [{ text: "sorry" }] } }] });
    const res = await runStudioRequest({ mode: "generate", prompt: "a robot", who });
    expect(res).toEqual({ ok: false, reason: "no_image", remaining: 3 });
    expect(checkImage).not.toHaveBeenCalled();
    expect(logged[0]).toMatchObject({ reason: "no_image", images: 0 });
  });

  it("edits one image with the edit prompt and doesn't send it to the request check", async () => {
    const image = { mimeType: "image/png", data: "picked" };
    const res = await runStudioRequest({ mode: "edit", prompt: "make it green", image, who: { ...who, userId: "user-1" } });

    expect(res).toMatchObject({ ok: true, remaining: 4 });
    expect(generateContent).toHaveBeenCalledTimes(1);
    const parts = generateContent.mock.calls[0][0].contents[0].parts;
    expect(parts[0].text).toContain("Edit the attached kids' t-shirt print: make it green");
    expect(parts[1]).toEqual({ inlineData: image });
    expect(checkRequest).toHaveBeenCalledWith("make it green", undefined);
    expect(logged[0]).toMatchObject({ user_id: "user-1", visitor_id: null, kind: "edit", images: 1 });
  });

  it("sends a photo to cartoon with the request check and the drawing", async () => {
    const photo = { mimeType: "image/jpeg", data: "kid" };
    await runStudioRequest({ mode: "generate", prompt: "with a crown", style: "cartoon", image: photo, who });
    expect(checkRequest).toHaveBeenCalledWith("with a crown", photo);
    const parts = generateContent.mock.calls[0][0].contents[0].parts;
    expect(parts[0].text).toContain("attached photo");
    expect(parts[1]).toEqual({ inlineData: photo });
  });
});
