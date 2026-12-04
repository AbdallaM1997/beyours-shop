import type { Metadata } from "next";
import "@fontsource/fredoka/700.css";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/800.css";
import "../globals.css";

export const metadata: Metadata = { title: "BeYours Admin", robots: { index: false } };

// The admin area is English-only and sits outside the [locale] routes.
// Access control lives in (dashboard)/layout.tsx (role check) and src/middleware.ts (signed-in check).
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-mist">{children}</body>
    </html>
  );
}
