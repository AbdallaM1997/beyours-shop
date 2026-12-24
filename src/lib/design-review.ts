/**
 * Rules for the team's design check (no I/O here).
 *
 * Every ordered custom design waits in `design_check` until a designer or the owner approves it
 * or asks for changes. An order with custom designs only moves on to printing once all of them
 * are approved (src/lib/order-status.ts).
 */
import { garmentOf, type DesignScene } from "./design";
import type { OrderStatus } from "./order-status";
import { MIN_PRINT_DPI, printDpi, STUDIO_SIDES, type LayerKind, type StudioSide } from "./studio";
import { teeDpi, type PrintPart } from "./tee-pattern";

export const DESIGN_STATUSES = ["draft", "design_check", "approved", "rejected"] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];

/** What a reviewer can set: approve, ask for changes, or put it back in the queue. */
export const REVIEW_DECISIONS = ["approved", "rejected", "design_check"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

/** The queue tabs in Admin → Custom designs. */
export const QUEUE_TABS = ["design_check", "approved", "rejected"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

export const REVIEW_NOTE_MAX = 1000;

/** Once an order is printing (or later) its print files are in use, so the decision is final. */
const PAST_DESIGN_CHECK: OrderStatus[] = ["printing", "ready", "shipped", "delivered", "returned"];

/** Orders that still count: a cancelled order doesn't need its design checked. */
export const activeOrders = <T extends { status: OrderStatus }>(orders: T[]) => orders.filter((o) => o.status !== "cancelled");

export type ReviewCheck = { ok: true } | { ok: false; reason: "notOrdered" | "locked" | "same" };

export function canReview(status: DesignStatus, orderStatuses: OrderStatus[], to: ReviewDecision): ReviewCheck {
  const active = orderStatuses.filter((s) => s !== "cancelled");
  if (status === "draft" || active.length === 0) return { ok: false, reason: "notOrdered" };
  if (active.some((s) => PAST_DESIGN_CHECK.includes(s))) return { ok: false, reason: "locked" };
  if (status === to) return { ok: false, reason: "same" };
  return { ok: true };
}

export type ReviewForm = { ok: true; decision: ReviewDecision; note: string | null } | { ok: false; field: "decision" | "note" };

/** Asking for changes needs a note saying what to change; the note is optional otherwise. */
export function parseReviewForm(input: { decision?: unknown; note?: unknown }): ReviewForm {
  const decision = String(input.decision ?? "") as ReviewDecision;
  if (!REVIEW_DECISIONS.includes(decision)) return { ok: false, field: "decision" };
  const note = String(input.note ?? "").trim();
  if (note.length > REVIEW_NOTE_MAX || (decision === "rejected" && !note)) return { ok: false, field: "note" };
  return { ok: true, decision, note: note || null };
}

/** Every design on the order is approved (also true for orders without custom designs). */
export const allApproved = (statuses: (string | null | undefined)[]) => statuses.every((s) => s === "approved");

export type LayerInfo = {
  side: StudioSide;
  kind: LayerKind | "unknown";
  name: string;
  /** The words of a text layer. */
  text?: string;
  /** Effective print resolution of a picture layer. */
  dpi?: number;
  lowRes: boolean;
};

const KINDS: LayerKind[] = ["ai", "text", "sticker", "photo"];

/** What each print file is, for the team. */
export const PART_LABELS: Record<PrintPart, string> = {
  front: "Front",
  back: "Back",
  leftSleeve: "Left sleeve",
  rightSleeve: "Right sleeve",
  leftSleeveBack: "Left sleeve, back half",
  rightSleeveBack: "Right sleeve, back half",
};

/**
 * The visible layers of a saved design, front first, with the print resolution of each picture
 * (whole-tee designs: on the design's tee size; older designs: on their fixed print areas).
 */
export function layerReport(scene: DesignScene, size: string): LayerInfo[] {
  const out: LayerInfo[] = [];
  for (const side of STUDIO_SIDES) {
    for (const o of scene.sides[side]?.objects ?? []) {
      if (o.visible === false) continue;
      const kind = KINDS.includes(o.layerKind as LayerKind) ? (o.layerKind as LayerKind) : "unknown";
      const isImage = String(o.type).toLowerCase() === "image";
      const scale = Math.max(Number(o.scaleX) || 1, Number(o.scaleY) || 1);
      const dpi = isImage && scale > 0 ? (scene.layout === "tee" ? teeDpi(garmentOf(scene), scale, size) : printDpi(scale)) : undefined;
      out.push({
        side,
        kind,
        name: typeof o.layerName === "string" ? o.layerName : "",
        ...(typeof o.text === "string" ? { text: o.text } : {}),
        ...(dpi !== undefined ? { dpi } : {}),
        lowRes: dpi !== undefined && dpi < MIN_PRINT_DPI,
      });
    }
  }
  return out;
}

/** File name for a downloaded print file, e.g. "order-1007-front.png". */
export function printFileName(part: PrintPart, orderNumbers: number[], designId: string) {
  const ref = orderNumbers.length ? `order-${[...orderNumbers].sort((a, b) => a - b).join("-")}` : `design-${designId.slice(0, 8)}`;
  return `${ref}-${part}.png`;
}
