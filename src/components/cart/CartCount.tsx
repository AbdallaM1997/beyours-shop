"use client";

import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";
import { itemCount } from "@/lib/cart";
import { CART_BUMP_EVENT, reducedMotion } from "@/components/motion/effects";
import { useCart } from "./cart-store";

export function CartCount() {
  const locale = useLocale();
  const count = itemCount(useCart());
  const ref = useRef<HTMLSpanElement>(null);

  // The number pops when something lands in the cart (see flyToCart).
  useEffect(() => {
    const pop = () => {
      if (reducedMotion()) return;
      ref.current?.animate([{ transform: "scale(1)" }, { transform: "scale(1.8) rotate(-12deg)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
    };
    window.addEventListener(CART_BUMP_EVENT, pop);
    return () => window.removeEventListener(CART_BUMP_EVENT, pop);
  }, []);

  return (
    <span ref={ref} aria-live="polite" className="inline-block">
      {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en").format(count)}
    </span>
  );
}
