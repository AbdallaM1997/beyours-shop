/**
 * Admin → Settings: shipping fees per governorate and the team's roles. Pure so it can be tested;
 * the actions are in src/server/admin-settings.ts.
 */
import { egpToPiasters, piastersToEgp } from "./admin-products";
import { isPlausibleEmail, STAFF_ROLES, toLatinDigits, type StaffRole } from "./auth";
import type { Piasters } from "./price";

/** Highest delivery fee the form accepts, in piasters (EGP 5,000). */
export const MAX_SHIPPING_FEE: Piasters = 500_000;
export const MAX_DELIVERY_DAYS = 30;

export type ZoneRow = { id: number; fee: Piasters; days: string };
export type ZoneUpdate = { id: number; fee: Piasters; days: string };

/**
 * Delivery time as stored ("2-4", or "3" for an exact day count). Accepts "2–4", "2 to 4",
 * spaces and Arabic digits. Null when it isn't 1–30 days with the shorter time first.
 */
export function normalizeDays(input: string): string | null {
  const parts = toLatinDigits(input)
    .trim()
    .split(/\s*(?:-|–|—|to|إلى|الى)\s*/i);
  if (parts.length < 1 || parts.length > 2 || !parts.every((p) => /^\d{1,2}$/.test(p))) return null;
  const [from, to = from] = parts.map(Number);
  if (from < 1 || to > MAX_DELIVERY_DAYS || from > to) return null;
  return from === to ? String(from) : `${from}-${to}`;
}

export type ShippingFormResult =
  | { ok: true; updates: ZoneUpdate[] }
  | { ok: false; fields: Record<string, "fee" | "days"> };

/**
 * The shipping table form: inputs `fee:<zoneId>` (EGP, 0 = free) and `days:<zoneId>`. Returns
 * only the zones that changed; unknown ids are ignored.
 */
export function parseShippingForm(entries: Iterable<[string, FormDataEntryValue]>, zones: ZoneRow[]): ShippingFormResult {
  const byId = new Map(zones.map((z) => [z.id, z]));
  const fields: Record<string, "fee" | "days"> = {};
  const next = new Map<number, { fee?: Piasters; days?: string }>();

  for (const [name, raw] of entries) {
    const m = /^(fee|days):(\d+)$/.exec(name);
    if (!m || typeof raw !== "string") continue;
    const id = Number(m[2]);
    if (!byId.has(id)) continue;
    const entry = next.get(id) ?? {};
    if (m[1] === "fee") {
      const fee = egpToPiasters(toLatinDigits(raw));
      if (fee === null || fee > MAX_SHIPPING_FEE) fields[name] = "fee";
      else entry.fee = fee;
    } else {
      const days = normalizeDays(raw);
      if (days === null) fields[name] = "days";
      else entry.days = days;
    }
    next.set(id, entry);
  }
  if (Object.keys(fields).length) return { ok: false, fields };

  const updates: ZoneUpdate[] = [];
  for (const [id, e] of next) {
    const z = byId.get(id)!;
    const fee = e.fee ?? z.fee;
    const days = e.days ?? z.days;
    if (fee !== z.fee || days !== z.days) updates.push({ id, fee, days });
  }
  return { ok: true, updates };
}

/** The "free delivery from" input (EGP). Empty turns the offer off; 0 is refused (set the fees to 0 instead). */
export function parseFreeFrom(input: string): { ok: true; value: Piasters | null } | { ok: false } {
  const text = toLatinDigits(input).trim();
  if (text === "") return { ok: true, value: null };
  const value = egpToPiasters(text);
  return value === null || value <= 0 ? { ok: false } : { ok: true, value };
}

/** EGP text for the fee input. */
export const feeInputValue = (fee: Piasters) => piastersToEgp(fee);

/** "customer" here means: take away staff access. */
export const TEAM_ROLES = [...STAFF_ROLES, "customer"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const ROLE_INFO: Record<StaffRole, string> = {
  owner: "Everything: prices, products, refunds, settings and the team",
  fulfilment: "Orders, stock and shipping; can't change prices or refund",
  designer: "Checks custom designs; can move orders out of design check",
};

export type RoleChangeCheck = { ok: true } | { ok: false; reason: "notOwner" | "self" | "same" | "invalid" };

/**
 * Whether the acting staff member may give someone a new role. Only the owner manages the team,
 * and never their own role, so the shop always keeps at least one owner.
 */
export function checkRoleChange(actor: { id: string; role: StaffRole }, target: { id: string; role: string }, to: string): RoleChangeCheck {
  if (actor.role !== "owner") return { ok: false, reason: "notOwner" };
  if (!(TEAM_ROLES as readonly string[]).includes(to)) return { ok: false, reason: "invalid" };
  if (actor.id === target.id) return { ok: false, reason: "self" };
  if (target.role === to) return { ok: false, reason: "same" };
  return { ok: true };
}

/** The "add a team member" form: an email and a staff role. */
export function parseAddMemberForm(form: { email?: string; role?: string }):
  | { ok: true; email: string; role: StaffRole }
  | { ok: false; fields: Partial<Record<"email" | "role", string>> } {
  const email = (form.email ?? "").trim().toLowerCase();
  const role = form.role ?? "";
  const fields: Partial<Record<"email" | "role", string>> = {};
  if (!isPlausibleEmail(email)) fields.email = "email";
  if (!(STAFF_ROLES as readonly string[]).includes(role)) fields.role = "role";
  return Object.keys(fields).length ? { ok: false, fields } : { ok: true, email, role: role as StaffRole };
}
