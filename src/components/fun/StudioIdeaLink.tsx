"use client";

import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { STUDIO_IDEA_KEY } from "@/lib/studio";

/**
 * A link that opens the Studio with `idea` already typed in the "Imagine it" box. The idea goes
 * through sessionStorage (STUDIO_IDEA_KEY), not the address, so a kid's name never sits in a link.
 */
export function StudioIdeaLink({ idea, className, children }: { idea: string; className?: string; children: ReactNode }) {
  return (
    <Link
      href={{ pathname: "/studio", query: { tab: "imagine" } }}
      className={className}
      onClick={() => {
        try {
          sessionStorage.setItem(STUDIO_IDEA_KEY, idea);
        } catch {
          // Private browsing without storage: the Studio just opens with an empty box.
        }
      }}
    >
      {children}
    </Link>
  );
}
