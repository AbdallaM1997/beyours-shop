"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const items = [
  { label: "Overview", href: "/admin" },
  { label: "Orders", href: "/admin/orders" },
  { label: "Products", href: "/admin/products" },
  { label: "Custom designs", href: "/admin/designs" },
  { label: "Customers", href: "/admin/customers" },
  { label: "Settings", href: "/admin/settings" },
];

/** Admin sidebar links. Items without a page yet are shown greyed out. */
export function AdminNav() {
  const path = usePathname();
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((i) => (
        <li key={i.label}>
          {i.href ? (
            <Link
              href={i.href}
              aria-current={active(i.href) ? "page" : undefined}
              className={cn("block rounded-xl px-3.5 py-3 font-extrabold", active(i.href) ? "bg-paper text-ink" : "text-paper hover:bg-brand-blue-light")}
            >
              {i.label}
            </Link>
          ) : (
            <span className="block px-3.5 py-3 font-extrabold text-paper/50">
              {i.label} <span className="text-xs font-bold">(soon)</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
