import { ARABIC_RANGE, LATIN_RANGE, STUDIO_FONTS, type StudioFont } from "@/lib/studio-fonts";

const added = new Set<string>();

/** Make a Studio font ready to draw with: register its files (once) and wait until they have loaded. */
export async function loadStudioFont(font: StudioFont) {
  if (font.files && !added.has(font.id)) {
    added.add(font.id);
    const faces = [new FontFace(font.family, `url(/fonts/studio/${font.files.latin}) format("woff2")`, { weight: String(font.weight), unicodeRange: LATIN_RANGE })];
    if (font.files.arabic) faces.push(new FontFace(font.family, `url(/fonts/studio/${font.files.arabic}) format("woff2")`, { weight: String(font.weight), unicodeRange: ARABIC_RANGE }));
    for (const f of faces) document.fonts.add(f);
  }
  const spec = `${font.weight} 48px "${font.family}"`;
  // A font that won't load falls back to the next in the list; the text still shows.
  await Promise.all([document.fonts.load(spec, "Abc"), font.arabic ? document.fonts.load(spec, "أبج") : null]).catch(() => undefined);
}

/** Every Studio font, for the picker's previews. */
export const loadAllStudioFonts = () => Promise.all(STUDIO_FONTS.map(loadStudioFont));
