/**
 * Fonts customers can pick for text in the Studio (no browser code here, so it can be tested).
 *
 * The four site fonts are already on every page (@fontsource, see the [locale] layout). The others
 * are free fonts (OFL / Apache) from @fontsource packages, copied into /public/fonts/studio by
 * scripts/copy-studio-fonts.mjs on install, and loaded only when the Studio's font picker opens.
 * A text layer stores a font list: the chosen font first, then an Arabic font for any Arabic
 * letters the chosen one lacks, so Arabic never prints as boxes.
 */

export type StudioFont = {
  id: string;
  /** The CSS font family name. */
  family: string;
  /** Display fonts come in one weight. */
  weight: 400 | 700;
  /** Has Arabic letters of its own. */
  arabic: boolean;
  /** Font files in /fonts/studio (only for fonts the site doesn't already load). */
  files?: { latin: string; arabic?: string };
};

export const LATIN_RANGE =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
export const ARABIC_RANGE =
  "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";

const file = (pkg: string, weight = 400) => `${pkg}-latin-${weight}-normal.woff2`;
const arabicFile = (pkg: string, weight = 400) => `${pkg}-arabic-${weight}-normal.woff2`;

export const STUDIO_FONTS: readonly StudioFont[] = [
  { id: "fredoka", family: "Fredoka", weight: 700, arabic: false },
  { id: "baloo", family: "Baloo Bhaijaan 2", weight: 700, arabic: true },
  { id: "lilita", family: "Lilita One", weight: 400, arabic: false, files: { latin: file("lilita-one") } },
  { id: "luckiest", family: "Luckiest Guy", weight: 400, arabic: false, files: { latin: file("luckiest-guy") } },
  { id: "bungee", family: "Bungee", weight: 400, arabic: false, files: { latin: file("bungee") } },
  { id: "marker", family: "Permanent Marker", weight: 400, arabic: false, files: { latin: file("permanent-marker") } },
  { id: "pacifico", family: "Pacifico", weight: 400, arabic: false, files: { latin: file("pacifico") } },
  { id: "lalezar", family: "Lalezar", weight: 400, arabic: true, files: { latin: file("lalezar"), arabic: arabicFile("lalezar") } },
  { id: "rakkas", family: "Rakkas", weight: 400, arabic: true, files: { latin: file("rakkas"), arabic: arabicFile("rakkas") } },
  { id: "reemKufiFun", family: "Reem Kufi Fun", weight: 700, arabic: true, files: { latin: file("reem-kufi-fun", 700), arabic: arabicFile("reem-kufi-fun", 700) } },
  { id: "cairo", family: "Cairo", weight: 700, arabic: true },
  { id: "nunito", family: "Nunito", weight: 700, arabic: false },
];

/** The font Arabic letters fall back to when the chosen font has none. */
const ARABIC_FALLBACK = "Baloo Bhaijaan 2";

const hasArabic = (text: string) => /[؀-ۿ]/.test(text);

/** The font a new text starts in: Fredoka, or Baloo Bhaijaan 2 for Arabic words. */
export const defaultFont = (text: string) => STUDIO_FONTS.find((f) => f.id === (hasArabic(text) ? "baloo" : "fredoka"))!;

/** The font list a text layer stores for a font (chosen font, then the Arabic fallback). */
export function fontStack(font: StudioFont) {
  return `"${font.family}", "${ARABIC_FALLBACK}", sans-serif`;
}

/** The Studio font a stored font list (or a bare family name, as older designs have) starts with. */
export function fontOf(fontFamily: unknown): StudioFont | null {
  if (typeof fontFamily !== "string") return null;
  const first = fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
  return STUDIO_FONTS.find((f) => f.family === first) ?? null;
}
