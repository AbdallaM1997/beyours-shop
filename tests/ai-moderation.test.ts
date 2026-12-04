import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
vi.mock("@/server/ai/client", () => ({ ai: () => ({ models: { generateContent } }) }));

const { checkImage, checkRequest } = await import("@/server/ai/moderation");

const answer = (text: string | undefined) => ({ text, usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 10 } });

beforeEach(() => generateContent.mockReset());

describe("AI safety check", () => {
  it("returns the model's verdict and its cost", async () => {
    generateContent.mockResolvedValue(answer('{"verdict":"ok"}'));
    const res = await checkRequest("a dinosaur");
    expect(res.verdict).toBe("ok");
    expect(res.costUsd).toBeCloseTo(0.000325);
    const sent = generateContent.mock.calls[0][0];
    expect(sent.contents[0].parts).toEqual([{ text: "Customer request: a dinosaur" }]);
    expect(sent.config.temperature).toBe(0);
  });

  it("passes brand and unsafe verdicts through", async () => {
    generateContent.mockResolvedValue(answer('{"verdict":"brand_or_character"}'));
    expect((await checkRequest("a mouse with round ears")).verdict).toBe("brand_or_character");
    generateContent.mockResolvedValue(answer('{"verdict":"unsafe"}'));
    expect((await checkImage({ mimeType: "image/png", data: "x" })).verdict).toBe("unsafe");
  });

  it("treats an unreadable or unknown answer as unsafe", async () => {
    for (const text of ["not json", '{"verdict":"maybe"}', undefined]) {
      generateContent.mockResolvedValue(answer(text));
      expect((await checkImage({ mimeType: "image/png", data: "x" })).verdict).toBe("unsafe");
    }
  });

  it("attaches a photo to the request check", async () => {
    generateContent.mockResolvedValue(answer('{"verdict":"ok"}'));
    const photo = { mimeType: "image/jpeg", data: "kid" };
    await checkRequest("as a superhero", photo);
    expect(generateContent.mock.calls[0][0].contents[0].parts).toEqual([
      { text: "Customer request: as a superhero" },
      { text: "Attached image:" },
      { inlineData: photo },
    ]);
  });
});
