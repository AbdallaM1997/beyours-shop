/**
 * Draws the BeYours app icons from one vector: a yellow sticker bolt on a brand-blue square.
 * Run `node scripts/make-icons.mjs` after changing the drawing; it writes
 *   src/app/icon.svg, src/app/favicon.ico (16, 32, 48), src/app/apple-icon.png (180),
 *   public/icons/icon-192.png, icon-512.png, maskable-512.png (for the web manifest).
 * Uses Playwright's Chromium (dev dependency) to draw the SVG into PNGs.
 */
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

// Brand tokens (globals.css): blue #2403B8, yellow #FFBF03, ink #000000.
const BLUE = "#2403B8";
const YELLOW = "#FFBF03";
const INK = "#000000";
const BOLT = "M58 9 L24 56 L45 56 L37 91 L76 41 L54 41 L65 9 Z";

/** The bolt with its offset sticker shadow, scaled about the centre. */
const bolt = (scale = 1) => `
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)" stroke-linejoin="round">
    <path d="${BOLT}" transform="translate(4 4)" fill="${INK}" stroke="${INK}" stroke-width="6" />
    <path d="${BOLT}" fill="${YELLOW}" stroke="${INK}" stroke-width="6" />
  </g>`;

/** Rounded square with a black border: browser tabs and the default icon. */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect x="2" y="2" width="96" height="96" rx="22" fill="${BLUE}" stroke="${INK}" stroke-width="4" />${bolt(0.92)}
</svg>`;

/** Full square, no transparency: iOS rounds the corners itself. */
const square = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="${BLUE}" />${bolt(scale)}
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
/** Draws the SVG onto a canvas at exactly `size` px (vector, so every size stays sharp). */
async function png(svg, size) {
  const dataUrl = await page.evaluate(
    async ({ svg, size }) => {
      const img = new Image();
      img.src = `data:image/svg+xml;base64,${btoa(svg)}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(img, 0, 0, size, size);
      return canvas.toDataURL("image/png");
    },
    { svg: svg.replace("<svg ", `<svg width="${size}" height="${size}" `), size },
  );
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

/** .ico holding PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

await writeFile("src/app/icon.svg", rounded.trim() + "\n");
const small = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(rounded, size) })));
await writeFile("src/app/favicon.ico", ico(small));
await writeFile("src/app/apple-icon.png", await png(square(0.78), 180));
await writeFile("public/icons/icon-192.png", await png(rounded, 192));
await writeFile("public/icons/icon-512.png", await png(rounded, 512));
// Android crops maskable icons to a circle: keep the bolt inside the middle 80%.
await writeFile("public/icons/maskable-512.png", await png(square(0.66), 512));
await browser.close();
console.log("icons written");
