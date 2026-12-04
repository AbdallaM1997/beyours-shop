import { describe, expect, it } from "vitest";
import { isPlausibleEmail, isStaffRole, normalizeEgyptPhone, safeNextPath } from "@/lib/auth";

describe("normalizeEgyptPhone", () => {
  it("accepts local, international and spaced forms", () => {
    for (const input of ["01012345678", "010 1234 5678", "010-1234-5678", "+201012345678", "00201012345678", "201012345678", "1012345678"]) {
      expect(normalizeEgyptPhone(input)).toBe("+201012345678");
    }
  });

  it("accepts Arabic-Indic digits", () => {
    expect(normalizeEgyptPhone("٠١١٢٣٤٥٦٧٨٩")).toBe("+201123456789");
  });

  it("accepts all four operators", () => {
    expect(["010", "011", "012", "015"].map((p) => normalizeEgyptPhone(`${p}12345678`))).toEqual([
      "+201012345678",
      "+201112345678",
      "+201212345678",
      "+201512345678",
    ]);
  });

  it("rejects landlines, wrong lengths, other countries and junk", () => {
    for (const input of ["0223456789", "013 1234 5678", "0101234567", "010123456789", "+971501234567", "abc", "", "010x2345678"]) {
      expect(normalizeEgyptPhone(input)).toBeNull();
    }
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths with query and hash", () => {
    expect(safeNextPath("/ar/account")).toBe("/ar/account");
    expect(safeNextPath("/en/cart?x=1#top")).toBe("/en/cart?x=1#top");
  });

  it("blocks open redirects", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "evil", "javascript:alert(1)", "/\u0000x"]) {
      expect(safeNextPath(bad, "/fallback")).toBe("/fallback");
    }
  });

  it("falls back when missing", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined, "/ar")).toBe("/ar");
  });
});

describe("misc", () => {
  it("checks emails loosely", () => {
    expect(isPlausibleEmail(" mama@example.com ")).toBe(true);
    expect(isPlausibleEmail("mama@example")).toBe(false);
    expect(isPlausibleEmail("not an email")).toBe(false);
  });

  it("knows staff roles", () => {
    expect(isStaffRole("owner")).toBe(true);
    expect(isStaffRole("customer")).toBe(false);
    expect(isStaffRole(undefined)).toBe(false);
  });
});
