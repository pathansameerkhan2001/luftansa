"use client";

import { cartCount, useCart } from "@/lib/cart/cart-store";

/** Item count on the header bag icon (hidden when the bag is empty). */
export function CartCountBadge() {
  const count = cartCount(useCart());
  if (count === 0) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className="absolute top-1 right-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-brand-black px-1 text-[10.5px] leading-[18px] font-semibold text-white tabular-nums ring-2 ring-brand-ivory"
      >
        {count > 99 ? "99+" : count}
      </span>
      <span className="sr-only">, {count} {count === 1 ? "item" : "items"}</span>
    </>
  );
}
