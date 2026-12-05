import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { routing } from "@/i18n/routing";

// The picture shown when a BeYours link is shared (WhatsApp, Facebook, X...). It has no words, so
// one design serves both languages; the title and description come with the link. Product pages
// use their own photos instead.
export const alt = "BeYours";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Image rendering can't read the CSS theme, so these repeat the brand tokens from globals.css.
const BRAND = { blue: "#2403b8", pink: "#f60883", yellow: "#ffbf03", lime: "#98f800", ink: "#000000", paper: "#ffffff" };

async function picture(name: string) {
  const file = await readFile(join(process.cwd(), "public", "brand", name));
  return `data:image/png;base64,${file.toString("base64")}`;
}

export default async function OpenGraphImage() {
  const [logo, bolt, lips, peace] = await Promise.all(["logo.png", "bolt.png", "lips.png", "peace-hand.png"].map(picture));
  const sticker = (bg: string, rotate: number) => ({
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    position: "absolute" as const,
    background: bg,
    border: `6px solid ${BRAND.ink}`,
    borderRadius: 40,
    boxShadow: `10px 10px 0 ${BRAND.ink}`,
    transform: `rotate(${rotate}deg)`,
  });

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: BRAND.blue, position: "relative" }}>
        <div style={{ ...sticker(BRAND.yellow, -10), top: 46, left: 56, width: 150, height: 180 }}>
          <img src={bolt} width={80} height={134} alt="" />
        </div>
        <div style={{ ...sticker(BRAND.lime, 8), bottom: 46, right: 70, width: 210, height: 160 }}>
          <img src={peace} width={170} height={118} alt="" />
        </div>
        <div style={{ ...sticker(BRAND.pink, 10), top: 50, right: 60, width: 190, height: 160 }}>
          <img src={lips} width={150} height={118} alt="" />
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: BRAND.paper,
            border: `8px solid ${BRAND.ink}`,
            borderRadius: 48,
            boxShadow: `14px 14px 0 ${BRAND.ink}`,
            padding: "44px 52px",
            transform: "rotate(-2deg)",
          }}
        >
          <img src={logo} width={600} height={179} alt="" />
        </div>
      </div>
    ),
    size,
  );
}
