import { describe, expect, it } from "vitest";
import { activeOrders, allApproved, canReview, layerReport, parseReviewForm, printFileName } from "@/lib/design-review";
import type { DesignScene } from "@/lib/design";

describe("canReview", () => {
  it("lets the team decide while the order is before printing", () => {
    expect(canReview("design_check", ["new"], "approved")).toEqual({ ok: true });
    expect(canReview("design_check", ["design_check"], "rejected")).toEqual({ ok: true });
    expect(canReview("approved", ["design_check"], "design_check")).toEqual({ ok: true });
    expect(canReview("rejected", ["design_check"], "approved")).toEqual({ ok: true });
  });

  it("is final once an order with the design is printing or later", () => {
    expect(canReview("approved", ["printing"], "design_check")).toEqual({ ok: false, reason: "locked" });
    expect(canReview("approved", ["design_check", "delivered"], "rejected")).toEqual({ ok: false, reason: "locked" });
  });

  it("ignores cancelled orders and drafts", () => {
    expect(canReview("design_check", ["cancelled"], "approved")).toEqual({ ok: false, reason: "notOrdered" });
    expect(canReview("draft", ["new"], "approved")).toEqual({ ok: false, reason: "notOrdered" });
    expect(canReview("design_check", ["cancelled", "new"], "approved")).toEqual({ ok: true });
  });

  it("refuses the decision it already has", () => {
    expect(canReview("approved", ["design_check"], "approved")).toEqual({ ok: false, reason: "same" });
  });
});

describe("parseReviewForm", () => {
  it("needs a note when asking for changes", () => {
    expect(parseReviewForm({ decision: "rejected", note: "  " })).toEqual({ ok: false, field: "note" });
    expect(parseReviewForm({ decision: "rejected", note: " Blurry photo " })).toEqual({ ok: true, decision: "rejected", note: "Blurry photo" });
  });
  it("keeps the note optional otherwise and rejects unknown decisions", () => {
    expect(parseReviewForm({ decision: "approved", note: "" })).toEqual({ ok: true, decision: "approved", note: null });
    expect(parseReviewForm({ decision: "draft" })).toEqual({ ok: false, field: "decision" });
    expect(parseReviewForm({ decision: "approved", note: "x".repeat(1001) })).toEqual({ ok: false, field: "note" });
  });
});

describe("helpers", () => {
  it("knows when every design is approved", () => {
    expect(allApproved([])).toBe(true);
    expect(allApproved(["approved", "approved"])).toBe(true);
    expect(allApproved(["approved", "design_check"])).toBe(false);
    expect(allApproved([null])).toBe(false);
  });

  it("drops cancelled orders", () => {
    expect(activeOrders([{ status: "cancelled" as const }, { status: "new" as const }])).toEqual([{ status: "new" }]);
  });

  it("names print files after the orders", () => {
    expect(printFileName("front", [1012, 1007], "ab0aa2d4-3a73-4f58-8452-4367ac2f5003")).toBe("order-1007-1012-front.png");
    expect(printFileName("back", [], "ab0aa2d4-3a73-4f58-8452-4367ac2f5003")).toBe("design-ab0aa2d4-back.png");
  });
});

describe("layerReport", () => {
  const scene: DesignScene = {
    sides: {
      back: { objects: [{ type: "IText", text: "Ziad", layerKind: "text", layerName: "Ziad" }] },
      front: {
        objects: [
          // 512 px art stretched over most of the print area: soft.
          { type: "Image", src: "asset:0", scaleX: 0.8, scaleY: 0.8, layerKind: "ai", layerName: "Dino" },
          // 2400 px photo drawn small: sharp.
          { type: "Image", src: "asset:1", scaleX: 0.1, scaleY: 0.1, layerKind: "photo", layerName: "Photo" },
          { type: "Image", src: "asset:2", visible: false, layerKind: "sticker" },
        ],
      },
    },
  };

  it("lists visible layers front first with picture DPI", () => {
    const layers = layerReport(scene, "6-7");
    expect(layers.map((l) => [l.side, l.kind])).toEqual([["front", "ai"], ["front", "photo"], ["back", "text"]]);
    expect(layers[0]).toMatchObject({ dpi: 63, lowRes: true });
    expect(layers[1]).toMatchObject({ dpi: 508, lowRes: false });
    expect(layers[2]).toEqual({ side: "back", kind: "text", name: "Ziad", text: "Ziad", lowRes: false });
  });

  it("measures whole-tee pictures on the design's size: smaller tees print the same picture sharper", () => {
    const tee: DesignScene = { layout: "tee", sides: { front: { objects: [{ type: "Image", src: "asset:0", scaleX: 0.8, scaleY: 0.8, layerKind: "ai" }] } } };
    const small = layerReport(tee, "2-3")[0].dpi!;
    const big = layerReport(tee, "12-14")[0].dpi!;
    expect(small).toBeGreaterThan(big);
    expect(printFileName("leftSleeveBack", [1007], "ab0aa2d4")).toBe("order-1007-leftSleeveBack.png");
  });
});
