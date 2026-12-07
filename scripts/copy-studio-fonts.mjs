// Copies the Studio's extra text fonts (src/lib/studio-fonts.ts) from their @fontsource packages
// into public/fonts/studio, so the font picker can load them from this site. Runs after npm
// install; the copies are not committed.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packages = ["lilita-one", "luckiest-guy", "bungee", "permanent-marker", "pacifico", "lalezar", "rakkas", "reem-kufi-fun"];
const to = join(root, "public/fonts/studio");
mkdirSync(to, { recursive: true });
for (const pkg of packages) {
  const from = join(root, "node_modules/@fontsource", pkg, "files");
  if (!existsSync(from)) continue;
  for (const f of readdirSync(from)) if (/-(latin|arabic)-(400|700)-normal\.woff2$/.test(f)) copyFileSync(join(from, f), join(to, f));
}
