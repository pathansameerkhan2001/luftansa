"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { cart } from "@/lib/cart/cart-store";
import { currentCheckoutKey, forgetCheckoutKey } from "@/lib/cart/checkout-client";

/**
 * While a payment is still being confirmed, re-reads the order status from the
 * server every few seconds (up to ~2 minutes). Once paid, empties the bag, but
 * only if this browser's current checkout attempt is this order (an old link
 * opened later never empties a new bag).
 */
export function ConfirmationRefresher({ pending, paid, checkoutKey }: { pending: boolean; paid: boolean; checkoutKey: string }) {
  const router = useRouter();

  useEffect(() => {
    if (paid && currentCheckoutKey() === checkoutKey) {
      cart.clear();
      forgetCheckoutKey();
    }
  }, [paid, checkoutKey]);

  useEffect(() => {
    if (!pending) return;
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      if (n > 30) return window.clearInterval(id);
      router.refresh();
    }, 4000);
    return () => window.clearInterval(id);
  }, [pending, router]);

  return null;
}
