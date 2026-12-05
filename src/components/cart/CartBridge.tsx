"use client";

import Link from "next/link";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ADD_TO_CART_EVENT, type AddToCartDetail } from "@/lib/cart-events";
import { cart } from "@/lib/cart/cart-store";

/**
 * Connects purchase controls to the shopping bag: every add-to-cart event
 * (src/lib/cart-events.ts) is added to the bag, with a short confirmation.
 */
export function CartBridge() {
  const [added, setAdded] = useState<AddToCartDetail | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onAdd = (e: Event) => {
      const d = (e as CustomEvent<AddToCartDetail>).detail;
      if (!d?.slug || !d.optionId) return;
      cart.add({
        productId: d.slug,
        variantId: d.optionId,
        name: d.name,
        sizeLabel: d.optionLabel,
        priceInr: d.priceInr,
        quantity: d.quantity ?? 1,
        ...(d.maxQuantity !== undefined ? { maxQuantity: d.maxQuantity } : {}),
        ...(d.image ? { image: d.image } : {}),
      });
      setAdded(d);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAdded(null), 5000);
    };
    window.addEventListener(ADD_TO_CART_EVENT, onAdd);
    return () => {
      window.removeEventListener(ADD_TO_CART_EVENT, onAdd);
      window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4 sm:top-6 sm:justify-end sm:px-8">
      {added ? (
        <div role="status" className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-brand-gold/50 bg-brand-ivory/95 p-4 shadow-[0_18px_40px_-20px_rgba(23,23,23,0.55)] backdrop-blur-md">
          <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-black text-brand-gold">
            <Check aria-hidden="true" className="size-4" strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-brand-black">Added to your bag</p>
            <p className="truncate text-[13px] text-brand-text/75">
              {added.name} · {added.optionLabel} × {added.quantity ?? 1}
            </p>
            <Link
              href="/cart"
              onClick={() => setAdded(null)}
              className="mt-2 inline-flex text-[12.5px] font-semibold tracking-[0.08em] text-brand-black uppercase underline decoration-brand-gold underline-offset-4 hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
            >
              View bag &amp; checkout
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setAdded(null)}
            aria-label="Dismiss"
            className="-m-1 inline-flex size-8 items-center justify-center rounded-full text-brand-text/60 hover:text-brand-black focus-visible:outline-2 focus-visible:outline-brand-gold"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
