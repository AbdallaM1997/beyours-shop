import { describe, expect, it } from "vitest";
import { checkCost, imageCost, roundCost } from "@/lib/ai-cost";
import { formatNumber } from "@/lib/price";
import { CLEAN_BORDER_SHARE, lightBorderShare, maskCoverage, maskToAlpha, removeLightBackground, removePlainBackground } from "@/lib/remove-background";
import { cmToPx, DESIGN_UNITS, designUnits, placeImage, PRINT_MULTIPLIER, PRINT_PX, printAreaStyle, printDpi, printPx, STUDIO_SIDES } from "@/lib/studio";
import { buildEditPrompt, buildPhotoPrompt, DAILY_IP_LIMIT, isOverDailyLimit } from "@/server/ai/guard";

describe("Studio print geometry", () => {
  it("makes the 25 × 30 cm print area 2953 × 3543 px at 300 DPI", () => {
    expect(cmToPx(25)).toBe(2953);
    expect(cmToPx(30)).toBe(3543);
    expect(PRINT_PX).toEqual({ width: 2953, height: 3543 });
    // The editor scene scales to the print file without stretching.
    expect(DESIGN_UNITS.height * PRINT_MULTIPLIER).toBeCloseTo(3543, -1);
  });

  it("places a new image centred inside the given share of the print area", () => {
    const wide = placeImage(1000, 500, 0.5);
    expect(wide.scale).toBe(0.25);
    expect(wide.left).toBe(125);
    expect(wide.top).toBe(237.5);

    const tall = placeImage(100, 1000, 0.7);
    expect(tall.scale).toBeCloseTo(0.42);
    expect(tall.top).toBeCloseTo(90);
  });

  it("works out the print resolution of a scaled image", () => {
    // A 2953 px wide image filling the print width prints at 300 DPI.
    expect(printDpi(DESIGN_UNITS.width / 2953)).toBe(300);
    // A 512 px option stretched over the full width is far too soft to print.
    expect(printDpi(DESIGN_UNITS.width / 512)).toBeLessThan(120);
  });

  it("overlays the print area on the tee drawing in percentages", () => {
    expect(printAreaStyle()).toEqual({ left: "29.250%", top: "25.952%", width: "41.500%", height: "47.619%" });
    expect(printAreaStyle("leftSleeve")).toEqual({ left: "31.250%", top: "28.571%", width: "37.500%", height: "35.714%" });
  });

  it("has four print areas: 8 × 8 cm sleeves next to the 25 × 30 cm front and back", () => {
    expect(STUDIO_SIDES).toEqual(["front", "back", "leftSleeve", "rightSleeve"]);
    expect(designUnits("back")).toEqual(DESIGN_UNITS);
    expect(designUnits("rightSleeve")).toEqual({ width: 160, height: 160 });
    expect(printPx("leftSleeve")).toEqual({ width: 945, height: 945 });
    // One scale for every area: a sleeve's scene fills its print file.
    expect(designUnits("leftSleeve").width * PRINT_MULTIPLIER).toBeCloseTo(945, 0);
    expect(placeImage(100, 100, 0.5, "leftSleeve")).toEqual({ scale: 0.8, left: 40, top: 40 });
  });
});

/** An RGBA image filled with white, with the given pixels painted. */
function image(width: number, height: number, paint: Record<string, [number, number, number]>) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [key, [r, g, b]] of Object.entries(paint)) {
    const [x, y] = key.split(",").map(Number);
    data.set([r, g, b, 255], (y * width + x) * 4);
  }
  return data;
}
const alpha = (data: Uint8ClampedArray, width: number, x: number, y: number) => data[(y * width + x) * 4 + 3];

describe("removeLightBackground", () => {
  it("clears the white background but keeps white inside an outline", () => {
    // 5 × 5 with a black ring around the centre pixel, which stays white.
    const ring: Record<string, [number, number, number]> = {};
    for (const [x, y] of [[1, 1], [2, 1], [3, 1], [1, 2], [3, 2], [1, 3], [2, 3], [3, 3]]) ring[`${x},${y}`] = [0, 0, 0];
    const data = image(5, 5, ring);

    expect(removeLightBackground(data, 5, 5)).toBe(16);
    expect(alpha(data, 5, 0, 0)).toBe(0);
    expect(alpha(data, 5, 4, 2)).toBe(0);
    expect(alpha(data, 5, 1, 1)).toBe(255);
    expect(alpha(data, 5, 2, 2)).toBe(255);
  });

  it("treats near-white as background and stops at colours", () => {
    const data = image(3, 1, { "0,0": [240, 245, 250], "1,0": [255, 191, 3] });
    expect(removeLightBackground(data, 3, 1)).toBe(2);
    expect(alpha(data, 3, 1, 0)).toBe(255);
  });

  it("leaves a picture with no light edges alone", () => {
    const data = image(2, 2, { "0,0": [36, 3, 184], "1,0": [36, 3, 184], "0,1": [36, 3, 184], "1,1": [36, 3, 184] });
    expect(removeLightBackground(data, 2, 2)).toBe(0);
  });
});

describe("AI cost", () => {
  it("prices images by size plus input tokens", () => {
    expect(imageCost(4, "512")).toBeCloseTo(0.18);
    expect(imageCost(1, "2K", { inputTokens: 1_000_000 })).toBeCloseTo(0.601);
  });

  it("prices safety checks by tokens and rounds for the database", () => {
    expect(checkCost({ inputTokens: 1000, outputTokens: 10 })).toBeCloseTo(0.000325);
    expect(checkCost()).toBe(0);
    expect(roundCost(0.123456)).toBe(0.1235);
  });
});

describe("Studio prompts and limits", () => {
  it("builds photo and edit prompts with the brand style", () => {
    expect(buildPhotoPrompt("with a crown", "watercolor")).toContain("attached photo");
    expect(buildPhotoPrompt("with a crown", "watercolor")).toContain("watercolor");
    expect(buildEditPrompt("make it green")).toContain("make it green");
    expect(buildEditPrompt("make it green")).toContain("no logos");
  });

  it("has a higher limit per IP than per customer", () => {
    expect(isOverDailyLimit(29, DAILY_IP_LIMIT)).toBe(false);
    expect(isOverDailyLimit(30, DAILY_IP_LIMIT)).toBe(true);
  });
});

describe("formatNumber", () => {
  it("uses Arabic digits for Arabic", () => {
    expect(formatNumber(10, "ar")).toBe("١٠");
    expect(formatNumber(200, "en")).toBe("200");
  });
});

describe("lightBorderShare", () => {
  const img = (w: number, h: number, fill: (x: number, y: number) => [number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...fill(x, y), 255], (y * w + x) * 4);
    return data;
  };

  it("tells a bare drawing on white from a picture that runs to the edges", () => {
    const drawing = img(6, 6, (x, y) => (x > 1 && x < 4 && y > 1 && y < 4 ? [0, 0, 0] : [255, 255, 255]));
    expect(lightBorderShare(drawing, 6, 6)).toBe(1);
    expect(lightBorderShare(drawing, 6, 6)).toBeGreaterThanOrEqual(CLEAN_BORDER_SHARE);
    const photo = img(6, 6, (x) => (x < 3 ? [120, 140, 90] : [250, 250, 250]));
    expect(lightBorderShare(photo, 6, 6)).toBeLessThan(CLEAN_BORDER_SHARE);
  });
});

describe("removePlainBackground", () => {
  const px = (w: number, h: number, fill: (x: number, y: number) => [number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...fill(x, y), 255], (y * w + x) * 4);
    return data;
  };
  const alphaAt = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4 + 3];

  it("clears a plain coloured backdrop around the subject, not the subject", () => {
    // A green wall with a red subject in the middle.
    const data = px(6, 6, (x, y) => (x > 1 && x < 4 && y > 1 && y < 4 ? [220, 30, 30] : [40, 180, 60]));
    expect(removePlainBackground(data, 6, 6)).toBe(32);
    expect(alphaAt(data, 6, 0, 0)).toBe(0);
    expect(alphaAt(data, 6, 2, 2)).toBe(255);
  });

  it("leaves a busy photo alone", () => {
    const data = px(6, 6, (x, y) => [(x * 50) % 255, (y * 70) % 255, ((x + y) * 40) % 255]);
    expect(removePlainBackground(data, 6, 6)).toBe(0);
    expect(alphaAt(data, 6, 0, 0)).toBe(255);
  });
});

describe("cut-out masks", () => {
  it("measure how much of the photo is the person", () => {
    expect(maskCoverage(new Float32Array([0, 0.2, 0.6, 0.9]))).toBe(0.5);
    expect(maskCoverage(new Float32Array())).toBe(0);
  });

  it("turn confidence into soft alpha", () => {
    const a = maskToAlpha(new Float32Array([0.1, 0.5, 0.9]));
    expect([a[3], a[7], a[11]]).toEqual([0, 128, 255]);
  });
});
