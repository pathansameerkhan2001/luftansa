"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { buyNow } from "@/lib/cart/buy-now-store";
import { cart } from "@/lib/cart/cart-store";
import { currentCheckoutKey, forgetCheckoutKey } from "@/lib/cart/checkout-client";

/**
 * While a payment is still being confirmed, re-reads the order status from the
 * server every few seconds (up to ~2 minutes). Once paid, empties what was
 * bought (the bag, or the buy-now selection), but only if this browser's current
 * checkout attempt for it is this order (an old link opened later never empties
 * a new bag, and a buy-now order never empties the bag).
 */
export function ConfirmationRefresher({ pending, paid, checkoutKey }: { pending: boolean; paid: boolean; checkoutKey: string }) {
  const router = useRouter();

  useEffect(() => {
    if (!paid) return;
    if (currentCheckoutKey("bag") === checkoutKey) {
      cart.clear();
      forgetCheckoutKey("bag");
    }
    if (currentCheckoutKey("buy-now") === checkoutKey) {
      buyNow.clear();
      forgetCheckoutKey("buy-now");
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
