"use client";

import { Loader2, Lock, Minus, Plus, ShoppingBag, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { discountPercent, formatInr, type ProductOption } from "@/data/products";
import { buyNow } from "@/lib/cart/buy-now-store";
import { dispatchAddToCart } from "@/lib/cart-events";
import { BUY_NOW_HREF } from "@/lib/routes";
import { defaultOption } from "@/lib/storefront/default-option";
import { clampQuantity, maxQuantityFor } from "@/lib/storefront/quantity";
import type { ProductDetailData } from "./types";

const LOW_STOCK = 5;
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold";

function StockNote({ option }: { option: ProductOption }) {
  const stock = option.stockQuantity;
  if (stock === undefined) return null; // not configured: say nothing
  if (stock <= 0) return <p className="text-[13px] font-semibold text-[#9a3b2b]">Out of stock in {option.label}</p>;
  if (stock <= LOW_STOCK)
    return (
      <p className="text-[13px] font-medium text-[#7a5a2b]">
        Only {stock} left in {option.label}
      </p>
    );
  return (
    <p className="inline-flex items-center gap-2 text-[13px] text-brand-text/75">
      <span aria-hidden="true" className="size-2 rounded-full bg-[#4f7a4a]" />
      In stock
    </p>
  );
}

/** Size selector: radio group of size cards (label + price), arrow-key navigable. */
function SizeSelector({
  options,
  selectedId,
  onSelect,
  productName,
}: {
  options: readonly ProductOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  productName: string;
}) {
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.find((o) => o.id === selectedId);

  const onKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = options.findIndex((o) => o.id === selectedId);
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!delta) return;
    e.preventDefault();
    const j = (i + delta + options.length) % options.length;
    onSelect(options[j].id);
    refs.current[j]?.focus();
  };

  return (
    <div>
      <p id={labelId} className="text-[13px] font-semibold tracking-[0.04em] text-brand-black">
        Size: <span className="font-normal text-brand-text/80">{selected?.label}</span>
        <span className="sr-only"> for {productName}</span>
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeys}
        className={`mt-2.5 grid gap-2 sm:gap-3 ${options.length >= 3 ? "grid-cols-3" : options.length === 2 ? "grid-cols-2" : "grid-cols-1 sm:max-w-[200px]"}`}
      >
        {options.map((option, i) => {
          const isSelected = option.id === selectedId;
          const soldOut = option.stockQuantity !== undefined && option.stockQuantity <= 0;
          return (
            <button
              key={option.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onSelect(option.id)}
              className={`relative flex min-h-[64px] min-w-0 flex-col items-center justify-center rounded-2xl px-1 py-2.5 leading-tight transition-[background-color,border-color,box-shadow,scale] duration-300 ease-luxe active:scale-[0.97] motion-reduce:active:scale-100 ${FOCUS} ${
                isSelected
                  ? "border-2 border-brand-gold bg-[#1c1712] text-white shadow-[0_10px_22px_-12px_rgba(28,23,18,0.75)]"
                  : "border border-brand-gold/45 bg-white text-brand-black hover:border-brand-gold hover:bg-brand-ivory"
              }`}
            >
              <span className="text-[14px] font-medium sm:text-[15px]">{option.label}</span>
              <span className={`mt-1 text-[13px] lining-nums sm:text-[13.5px] ${isSelected ? "text-white/80" : "text-brand-text/70"}`}>
                {formatInr(option.priceInr)}
              </span>
              {soldOut ? <span className="mt-0.5 text-[10.5px] tracking-wide uppercase opacity-75">Sold out</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function QuantityStepper({
  quantity,
  max,
  onChange,
  disabled,
  compact = false,
}: {
  quantity: number;
  max: number;
  onChange: (q: number) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const size = compact ? "size-10" : "size-12";
  return (
    <div
      role="group"
      aria-label="Quantity"
      className={`flex shrink-0 items-center justify-between rounded-xl border border-brand-gold/50 bg-white ${compact ? "h-10 w-[112px]" : "h-12 w-[136px]"}`}
    >
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        disabled={disabled || quantity <= 1}
        aria-label="Decrease quantity"
        className={`inline-flex ${size} items-center justify-center rounded-l-xl text-brand-black transition-colors hover:bg-brand-gold/10 disabled:opacity-35 ${FOCUS}`}
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <output aria-live="polite" className="min-w-6 text-center text-[16px] font-semibold text-brand-black tabular-nums">
        {quantity}
      </output>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={disabled || quantity >= max}
        aria-label="Increase quantity"
        className={`inline-flex ${size} items-center justify-center rounded-r-xl text-brand-black transition-colors hover:bg-brand-gold/10 disabled:opacity-35 ${FOCUS}`}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** Gold "Buy now" beside the black "Add to bag": straight to checkout with the chosen size and quantity. */
function BuyNowButton({ onClick, leaving, detail, className }: { onClick: () => void; leaving: boolean; detail: string; className: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={leaving}
      aria-busy={leaving}
      data-buy-now
      className={`inline-flex min-w-0 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#e7d3a4_0%,#c6a76a_55%,#b08d4c_100%)] px-2 font-semibold text-brand-black ring-1 ring-brand-gold transition-[filter,box-shadow,scale] duration-300 ring-inset hover:shadow-[0_14px_28px_-16px_rgba(120,92,40,0.9)] hover:brightness-105 active:scale-[0.98] disabled:cursor-progress disabled:opacity-80 motion-reduce:active:scale-100 ${className} ${FOCUS}`}
    >
      {leaving ? (
        <Loader2 aria-hidden="true" className="size-[18px] shrink-0 animate-spin motion-reduce:animate-none" />
      ) : (
        <Zap aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.75} />
      )}
      Buy now
      <span className="sr-only">: {detail}</span>
    </button>
  );
}

/**
 * Name, confirmed facts, price, size, quantity and ordering, plus a sticky
 * mobile order bar that appears only while the main button is off screen (so
 * it never covers it).
 *
 * Ordering is online only: "Add to bag" puts the size and quantity in the
 * shopping bag (/cart → /checkout → Razorpay); "Buy now" takes just this size
 * and quantity straight to checkout (/checkout/buy-now) and leaves the bag as
 * it is. An order is confirmed only after its payment is verified on the server.
 */
export function ProductPurchase({ product }: { product: ProductDetailData }) {
  const { slug, name, category, description, options, concentration, gender } = product;
  // Default: 30 ml, else the smallest size. The shopper's choice is kept while they stay on this
  // product; a different product (slug) starts again from its own default.
  const [choice, setChoice] = useState(() => ({ slug, optionId: defaultOption(options)?.id }));
  const optionId = choice.slug === slug ? choice.optionId : undefined;
  const [quantity, setQuantity] = useState(1);
  const router = useRouter();
  const [leaving, startLeaving] = useTransition();
  const [showBar, setShowBar] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.id === optionId) ?? defaultOption(options);
  const max = maxQuantityFor(selected);
  const soldOut = max === 0;
  const total = selected ? selected.priceInr * quantity : 0;
  const discount = selected ? discountPercent(selected) : undefined;
  const facts = [concentration, gender].filter(Boolean);

  // Sticky bar: visible only while the main purchase buttons are out of view
  // and the end of the product content has not been reached.
  useEffect(() => {
    const actions = actionsRef.current;
    const end = document.getElementById("pdp-end");
    if (!actions) return;
    // A rAF-throttled scroll check (not IntersectionObserver): it also handles
    // jumps that skip straight past the end marker (e.g. the End key).
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const a = actions.getBoundingClientRect();
        const actionsVisible = a.bottom > 0 && a.top < window.innerHeight;
        const endReached = end ? end.getBoundingClientRect().top < window.innerHeight : false;
        setShowBar(!actionsVisible && !endReached);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const selectOption = (id: string) => {
    setChoice({ slug, optionId: id });
    const next = options.find((o) => o.id === id);
    setQuantity((q) => clampQuantity(q, next));
  };

  const changeQty = (q: number) => setQuantity(clampQuantity(q, selected));

  const canAddToBag = Boolean(selected) && !soldOut;
  const addToBag = () => {
    if (!selected || soldOut) return;
    dispatchAddToCart({
      slug,
      name,
      optionId: selected.id,
      optionLabel: selected.label,
      priceInr: selected.priceInr,
      quantity,
      maxQuantity: max,
      ...(product.images[0] ? { image: { src: product.images[0].src, alt: product.images[0].alt } } : {}),
    });
  };

  const buyThisNow = () => {
    if (!selected || soldOut) return;
    buyNow.set({
      productId: slug,
      variantId: selected.id,
      name,
      sizeLabel: selected.label,
      priceInr: selected.priceInr,
      quantity,
      maxQuantity: max,
    });
    startLeaving(() => router.push(BUY_NOW_HREF));
  };

  return (
    <div>
      <p className="inline-flex rounded-full border border-brand-gold/70 px-3 py-1 text-[10.5px] font-semibold tracking-[0.18em] text-brand-black uppercase">
        {category}
      </p>
      <h1 className="mt-3 font-serif text-[36px] leading-[1.04] font-semibold text-balance text-brand-black sm:text-[44px] lg:text-[48px]">
        {name}
      </h1>
      {facts.length > 0 ? (
        <p className="mt-2 text-[12.5px] font-medium tracking-[0.16em] text-brand-text/70 uppercase">{facts.join(" · ")}</p>
      ) : null}

      {selected ? (
        <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1" aria-live="polite">
          <span key={selected.priceInr} className="font-sans text-[30px] leading-none font-bold tracking-[-0.01em] text-brand-black lining-nums motion-safe:animate-value-in sm:text-[32px]">
            {formatInr(selected.priceInr)}
          </span>
          {selected.mrpInr ? (
            <span className="text-[16px] text-brand-text/50 line-through">
              <span className="sr-only">MRP </span>
              {formatInr(selected.mrpInr)}
            </span>
          ) : null}
          {discount ? (
            <span className="rounded-md bg-brand-gold/15 px-2 py-0.5 text-[12.5px] font-semibold text-[#7a5a2b] ring-1 ring-brand-gold/40">
              {discount}% off
            </span>
          ) : null}
          <span className="text-[13.5px] text-brand-text/65">for {selected.label}</span>
        </div>
      ) : null}

      {description ? (
        <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-pretty text-brand-text/80 sm:text-[15.5px]">{description}</p>
      ) : null}

      <div aria-hidden="true" className="mt-6 h-px bg-gradient-to-r from-brand-gold/50 via-brand-gold/25 to-transparent" />

      {selected ? (
        <>
          <div className="mt-6">
            <SizeSelector options={options} selectedId={selected.id} onSelect={selectOption} productName={name} />
          </div>

          {selected.stockQuantity !== undefined ? (
            <div className="mt-4">
              <StockNote option={selected} />
            </div>
          ) : null}

          <p className="mt-6 text-[13px] font-semibold tracking-[0.04em] text-brand-black">Quantity</p>
          <div ref={actionsRef} className="mt-2.5">
            <QuantityStepper quantity={quantity} max={max} onChange={changeQty} disabled={soldOut} />
            {canAddToBag ? (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={addToBag}
                  data-add-to-bag
                  className={`inline-flex h-[52px] min-w-0 items-center justify-center gap-2 rounded-xl bg-brand-black px-2 text-[15px] font-semibold text-white transition-[background-color,box-shadow,scale] duration-300 hover:bg-brand-text hover:shadow-[0_14px_28px_-16px_rgba(23,23,23,0.7)] active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`}
                >
                  <ShoppingBag aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.75} />
                  Add to bag
                  <span className="sr-only">: {name}, {selected.label}, quantity {quantity}</span>
                </button>
                <BuyNowButton onClick={buyThisNow} leaving={leaving} detail={`${name}, ${selected.label}, quantity ${quantity}`} className="h-[52px] text-[15px]" />
              </div>
            ) : (
              <span
                aria-disabled="true"
                className="mt-4 inline-flex h-[52px] w-full items-center justify-center rounded-xl border border-brand-gold/50 bg-white px-3 text-[14.5px] font-semibold text-brand-text/55"
              >
                Out of stock
              </span>
            )}
          </div>

          {canAddToBag ? (
            <p className="mt-3 inline-flex items-start gap-2 text-[12.5px] leading-relaxed text-brand-text/70" data-online-payment-note>
              <Lock aria-hidden="true" className="mt-[3px] size-3.5 shrink-0 text-brand-gold" strokeWidth={1.9} />
              <span>Pay securely online at checkout (UPI, debit and credit cards, netbanking) with free delivery.</span>
            </p>
          ) : null}

          {/* Sticky mobile order bar (only while the main order button is off screen). */}
          {canAddToBag ? (
            <div
              aria-hidden={!showBar}
              inert={!showBar}
              className={`fixed inset-x-0 bottom-0 z-30 border-t border-brand-gold/35 bg-brand-ivory/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-12px_28px_-18px_rgba(23,23,23,0.45)] backdrop-blur-md transition-transform duration-500 ease-luxe motion-reduce:transition-none lg:hidden ${
                showBar ? "translate-y-0" : "translate-y-full"
              }`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate font-serif text-[17px] leading-tight font-semibold text-brand-black">{name}</p>
                <p className="shrink-0 text-[13px] text-brand-text/75 tabular-nums">
                  {selected.label} × {quantity} · <span className="font-semibold text-brand-black">{formatInr(total)}</span>
                </p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={addToBag}
                  className={`inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl bg-brand-black px-2 text-[14px] font-semibold text-white transition-[background-color,scale] duration-300 hover:bg-brand-text active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`}
                >
                  <ShoppingBag aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.75} />
                  Add to bag
                  <span className="sr-only">: {name}, {selected.label}, quantity {quantity}</span>
                </button>
                <BuyNowButton onClick={buyThisNow} leaving={leaving} detail={`${name}, ${selected.label}, quantity ${quantity}`} className="h-11 text-[14px]" />
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-6 text-[13px] text-brand-text/60">This fragrance is not available to order online right now. Please check back soon.</p>
      )}
    </div>
  );
}
