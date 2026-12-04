/** Pure auth helpers shared by the login pages, the callback route and the admin guard. */

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function toLatinDigits(input: string) {
  return input.replace(/[٠-٩۰-۹]/g, (d) => {
    const i = ARABIC_DIGITS.indexOf(d);
    return String(i >= 0 ? i : PERSIAN_DIGITS.indexOf(d));
  });
}

/**
 * Normalise an Egyptian mobile number to E.164 (+201XXXXXXXXX), or null if it isn't one.
 * Accepts local (010…), international (+20 / 0020 / 20) forms, spaces, dashes and Arabic digits.
 * Egyptian mobiles are 01 + operator digit (0, 1, 2, 5) + 8 digits.
 */
export function normalizeEgyptPhone(input: string): string | null {
  let digits = toLatinDigits(input).replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) return null;

  let national: string;
  if (digits.startsWith("20")) national = digits.slice(2);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;

  return /^1[0125]\d{8}$/.test(national) ? `+20${national}` : null;
}

/** Light check before asking Supabase to send a link; Supabase does the real validation. */
export function isPlausibleEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.trim());
}

/**
 * Where to send someone after login. Only same-site paths are allowed, so a crafted
 * `?next=https://evil.example` (or `//evil.example`) can't turn login into an open redirect.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  try {
    // Resolve against a dummy origin: anything that changes the origin is rejected.
    const url = new URL(next, "https://beyours.invalid");
    if (url.origin !== "https://beyours.invalid") return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

export const STAFF_ROLES = ["owner", "fulfilment", "designer"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: unknown): role is StaffRole {
  return STAFF_ROLES.includes(role as StaffRole);
}
