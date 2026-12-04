"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { cart } from "@/components/cart/cart-store";

/**
 * Runs on the order page: empties the cart once the order is real (cash on delivery, or a paid
 * online order) and, while Paymob is still confirming, refreshes the page every few seconds.
 */
export function OrderAfterCheckout({ clearCart, waiting }: { clearCart: boolean; waiting: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (clearCart) cart.clear();
  }, [clearCart]);
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(() => {
      // Stop after about two minutes; the webhook may simply be late.
      if (++tries > 40) return clearInterval(timer);
      router.refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [waiting, router]);
  return null;
}
