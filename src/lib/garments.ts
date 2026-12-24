/**
 * The garments customers can design in the Studio. Each has a 3D model and a flat pattern:
 *
 * - `tee`: the model's own sewing pattern (scripts/tee-pattern.mjs → tee-pattern-data.ts), sleeves
 *   folded onto the body.
 * - `hoodie`, `sweatshirt`: prepared by scripts/prepare-garment.mjs from cloth-simulated models.
 *   Their flat views are the garment seen from the front and from the back, and prints are
 *   projected onto it from those sides (garments/<name>-data.ts). Hood, neck rib, hem band and
 *   cuffs are plain.
 *
 * Each garment is its own hidden blank product (slug `custom-<garment>`), with its own price and
 * stock per size × colour; the print prices are shared.
 */
export const GARMENTS = ["tee", "hoodie", "sweatshirt"] as const;
export type Garment = (typeof GARMENTS)[number];

export const isGarment = (g: unknown): g is Garment => typeof g === "string" && (GARMENTS as readonly string[]).includes(g);

/** The hidden blank product a garment is printed on. */
export const blankSlug = (g: Garment) => `custom-${g}`;

export type ModelCredit = { title: string; author: string; url: string; license: string };
