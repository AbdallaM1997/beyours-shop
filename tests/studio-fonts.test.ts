import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultFont, fontOf, fontStack, STUDIO_FONTS } from "@/lib/studio-fonts";

describe("Studio fonts", () => {
  it("start in Fredoka, or Baloo Bhaijaan 2 for Arabic words", () => {
    expect(defaultFont("Your name").family).toBe("Fredoka");
    expect(defaultFont("اسمك").family).toBe("Baloo Bhaijaan 2");
  });

  it("store a font list that falls back to an Arabic font", () => {
    const bungee = STUDIO_FONTS.find((f) => f.id === "bungee")!;
    expect(fontStack(bungee)).toBe('"Bungee", "Baloo Bhaijaan 2", sans-serif');
    expect(fontOf(fontStack(bungee))).toBe(bungee);
    // Designs from before the picker stored a bare family name.
    expect(fontOf("Fredoka")?.id).toBe("fredoka");
    expect(fontOf("'Comic Sans MS', cursive")).toBeNull();
    expect(fontOf(undefined)).toBeNull();
  });

  it("have unique ids and names, several that write Arabic, and their files on disk", () => {
    expect(new Set(STUDIO_FONTS.map((f) => f.id)).size).toBe(STUDIO_FONTS.length);
    expect(new Set(STUDIO_FONTS.map((f) => f.family)).size).toBe(STUDIO_FONTS.length);
    expect(STUDIO_FONTS.filter((f) => f.arabic).length).toBeGreaterThanOrEqual(4);
    const files = STUDIO_FONTS.flatMap((f) => (f.files ? [f.files.latin, f.files.arabic].filter(Boolean) : [])) as string[];
    // Copied from the @fontsource packages on install (scripts/copy-studio-fonts.mjs).
    const shipped = new Set(
      ["lilita-one", "luckiest-guy", "bungee", "permanent-marker", "pacifico", "lalezar", "rakkas", "reem-kufi-fun"].flatMap((p) =>
        readdirSync(join(process.cwd(), "node_modules/@fontsource", p, "files")),
      ),
    );
    for (const f of files) expect(shipped.has(f), f).toBe(true);
  });
});
