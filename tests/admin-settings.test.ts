import { describe, expect, it } from "vitest";
import { checkRoleChange, feeInputValue, normalizeDays, parseAddMemberForm, parseFreeFrom, parseShippingForm } from "@/lib/admin-settings";

describe("normalizeDays", () => {
  it("accepts ranges and single days in any common form", () => {
    expect(normalizeDays("2-4")).toBe("2-4");
    expect(normalizeDays(" 2 – 4 ")).toBe("2-4");
    expect(normalizeDays("1 to 2")).toBe("1-2");
    expect(normalizeDays("٣-٥")).toBe("3-5");
    expect(normalizeDays("٢ إلى ٤")).toBe("2-4");
    expect(normalizeDays("3")).toBe("3");
    expect(normalizeDays("3-3")).toBe("3");
  });

  it("refuses backwards, zero, too long or odd input", () => {
    for (const bad of ["", "4-2", "0-2", "2-31", "1-2-3", "two", "2.5", "-3"]) expect(normalizeDays(bad), bad).toBeNull();
  });
});

describe("parseShippingForm", () => {
  const zones = [
    { id: 1, fee: 5000, days: "2-4" },
    { id: 2, fee: 7500, days: "3-5" },
  ];

  it("returns only the zones that changed", () => {
    const r = parseShippingForm(
      [
        ["fee:1", "50"],
        ["days:1", "2-4"],
        ["fee:2", "80.5"],
        ["days:2", "3 – 6"],
        ["fee:99", "1"],
        ["other", "x"],
      ],
      zones,
    );
    expect(r).toEqual({ ok: true, updates: [{ id: 2, fee: 8050, days: "3-6" }] });
  });

  it("allows free delivery and Arabic digits", () => {
    expect(parseShippingForm([["fee:1", "٠"]], zones)).toEqual({ ok: true, updates: [{ id: 1, fee: 0, days: "2-4" }] });
  });

  it("flags every bad field and changes nothing", () => {
    const r = parseShippingForm(
      [
        ["fee:1", "-5"],
        ["days:1", "2-4"],
        ["fee:2", "6000"],
        ["days:2", "5-1"],
      ],
      zones,
    );
    expect(r).toEqual({ ok: false, fields: { "fee:1": "fee", "fee:2": "fee", "days:2": "days" } });
  });

  it("shows fees as EGP", () => {
    expect(feeInputValue(5000)).toBe("50");
    expect(feeInputValue(8050)).toBe("80.50");
  });
});

describe("team roles", () => {
  const owner = { id: "a", role: "owner" as const };

  it("lets the owner change someone else's role or remove staff access", () => {
    expect(checkRoleChange(owner, { id: "b", role: "fulfilment" }, "designer")).toEqual({ ok: true });
    expect(checkRoleChange(owner, { id: "b", role: "designer" }, "customer")).toEqual({ ok: true });
    expect(checkRoleChange(owner, { id: "b", role: "fulfilment" }, "owner")).toEqual({ ok: true });
  });

  it("refuses other roles, the owner's own role, no-ops and unknown roles", () => {
    expect(checkRoleChange({ id: "c", role: "fulfilment" }, { id: "b", role: "designer" }, "fulfilment")).toEqual({ ok: false, reason: "notOwner" });
    expect(checkRoleChange(owner, owner, "customer")).toEqual({ ok: false, reason: "self" });
    expect(checkRoleChange(owner, { id: "b", role: "designer" }, "designer")).toEqual({ ok: false, reason: "same" });
    expect(checkRoleChange(owner, { id: "b", role: "designer" }, "admin")).toEqual({ ok: false, reason: "invalid" });
  });

  it("reads the add-member form", () => {
    expect(parseAddMemberForm({ email: " Sara@Example.com ", role: "designer" })).toEqual({ ok: true, email: "sara@example.com", role: "designer" });
    expect(parseAddMemberForm({ email: "sara", role: "customer" })).toEqual({ ok: false, fields: { email: "email", role: "role" } });
  });
});

describe("parseFreeFrom", () => {
  it("reads EGP, turns the offer off when empty and refuses zero or text", () => {
    expect(parseFreeFrom("1400")).toEqual({ ok: true, value: 140000 });
    expect(parseFreeFrom("١٤٠٠")).toEqual({ ok: true, value: 140000 });
    expect(parseFreeFrom(" ")).toEqual({ ok: true, value: null });
    expect(parseFreeFrom("0")).toEqual({ ok: false });
    expect(parseFreeFrom("free")).toEqual({ ok: false });
  });
});
