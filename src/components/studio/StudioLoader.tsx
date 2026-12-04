"use client";

import dynamic from "next/dynamic";
import { TeeShape } from "@/components/ui/TeeShape";

/** Fabric.js needs the browser, so the Studio is loaded on the client only. */
export const StudioLoader = dynamic(() => import("./Studio").then((m) => m.Studio), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[70vh] items-center justify-center bg-mist">
      <TeeShape color="var(--color-brand-blue)" className="w-48 animate-pulse" />
    </div>
  ),
});
