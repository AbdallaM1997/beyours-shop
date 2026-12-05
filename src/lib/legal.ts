/**
 * Privacy policy and terms of sale (wording in messages/*.json → legal).
 *
 * While LEGAL_DRAFT is true the pages show a "draft" banner, are marked noindex and stay out of the
 * sitemap. Once the owner (ideally with a lawyer) approves the wording and fills in every
 * [bracketed] item: set it to false and update LEGAL_UPDATED.
 */
export const LEGAL_DRAFT = true;

/** Date shown as "Last updated" on both pages (YYYY-MM-DD). */
export const LEGAL_UPDATED = "2026-12-05";

export const LEGAL_PATHS = ["/privacy", "/terms"] as const;

export type LegalSection = { title: string; body: string[] };
