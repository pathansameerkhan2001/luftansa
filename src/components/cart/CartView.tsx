"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { formatInr } from "@/data/products";
import { cart, cartCount, useCart, type CartLine } from "@/lib/cart/cart-store";
import { api, CheckoutApiError, type Quote } from "@/lib/cart/checkout-client";
import { productHref } from "@/lib/routes";
import { MAX_QTY } from "@/lib/storefront/quantity";

export const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold";

/** True after hydration (the bag lives in localStorage, unknown during server rendering). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export type QuoteState = { status: "loading" } | { status: "ready"; quote: Quote } | { status: "error"; message: string; unavailable: boolean };

/** Server prices for the bag (or another line store), refreshed whenever a product, size or quantity changes. */
export function useQuote(lines: readonly CartLine[], store: Pick<typeof cart, "lines" | "reconcile"> = cart): QuoteState {
  const signature = useMemo(() => lines.map((l) => `${l.productId}:${l.variantId}:${l.quantity}`).join("|"), [lines]);
  const [state, setState] = useState<QuoteState>({ status: "loading" });

  useEffect(() => {
    if (!signature) return;
    let cancelled = false;
    setState((s) => (s.status === "ready" ? s : { status: "loading" }));
    const t = window.setTimeout(() => {
      api
        .quote(store.lines())
        .then((quote) => {
          if (cancelled) return;
          setState({ status: "ready", quote });
          // Keep displayed prices / limits in step with the server.
          store.reconcile([
            ...quote.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, priceInr: l.unitPriceInr })),
            ...quote.issues.filter((i) => i.available !== undefined).map((i) => ({ productId: i.productId, variantId: i.variantId, maxQuantity: i.available })),
          ]);
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          const err = e instanceof CheckoutApiError ? e : null;
          setState({
            status: "error",
            message: err?.body.message ?? "We could not confirm prices right now.",
            unavailable: err?.status === 503,
          });
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [signature, store]);

  return state;
}

function LineStepper({ line, max }: { line: CartLine; max: number }) {
  return (
    <div role="group" aria-label={`Quantity of ${line.name} ${line.sizeLabel}`} className="flex h-10 w-[112px] items-center justify-between rounded-xl border border-brand-gold/50 bg-white">
      <button
        type="button"
        onClick={() => cart.setQuantity(line.productId, line.variantId, line.quantity - 1)}
        disabled={line.quantity <= 1}
        aria-label="Decrease quantity"
        className={`inline-flex size-10 items-center justify-center rounded-l-xl text-brand-black hover:bg-brand-gold/10 disabled:opacity-35 ${FOCUS}`}
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <output aria-live="polite" className="min-w-6 text-center text-[15px] font-semibold text-brand-black tabular-nums">
        {line.quantity}
      </output>
      <button
        type="button"
        onClick={() => cart.setQuantity(line.productId, line.variantId, line.quantity + 1)}
        disabled={line.quantity >= max}
        aria-label="Increase quantity"
        className={`inline-flex size-10 items-center justify-center rounded-r-xl text-brand-black hover:bg-brand-gold/10 disabled:opacity-35 ${FOCUS}`}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

export function SummaryRows({ subtotalInr, deliveryInr, totalInr }: { subtotalInr: number; deliveryInr: number; totalInr: number }) {
  return (
    <dl className="space-y-2.5 text-[14.5px]">
      <div className="flex justify-between gap-4">
        <dt className="text-brand-text/75">Subtotal</dt>
        <dd className="font-medium text-brand-black tabular-nums">{formatInr(subtotalInr)}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-brand-text/75">Delivery</dt>
        <dd className="font-medium text-[#4f7a4a]">{deliveryInr === 0 ? "Free" : formatInr(deliveryInr)}</dd>
      </div>
      <div aria-hidden="true" className="h-px bg-brand-gold/30" />
      <div className="flex items-baseline justify-between gap-4">
        <dt className="font-semibold text-brand-black">Total payable</dt>
        <dd className="text-[20px] font-bold text-brand-black tabular-nums">{formatInr(totalInr)}</dd>
      </div>
    </dl>
  );
}

export function EmptyBag() {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-[24px] border border-brand-gold/35 bg-white/80 p-8 text-center">
      <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-brand-cream text-brand-black ring-1 ring-brand-gold/40">
        <ShoppingBag aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </span>
      <p className="mt-4 font-serif text-[24px] font-semibold text-brand-black">Your bag is empty</p>
      <p className="mt-2 text-[14.5px] text-brand-text/75">Discover our fragrances and add your favourites.</p>
      <Link
        href="/perfumes"
        className={`mt-6 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-black px-6 text-[15px] font-semibold text-white transition-colors hover:bg-brand-text ${FOCUS}`}
      >
        Explore perfumes
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );
}

/** /cart: the shopping bag with server-confirmed prices, stock and totals. */
export function CartView() {
  const hydrated = useHydrated();
  const lines = useCart();
  const quote = useQuote(lines);

  // The placeholder reserves roughly the bag's height so the footer starts below the fold and does not jump when the
  // bag appears (measured: CLS 0.24 → 0.007 on mobile with items, 0.13 → 0.03 empty).
  if (!hydrated) return <p className="mt-10 min-h-[60svh] text-center text-[14px] text-brand-text/60">Loading your bag…</p>;
  if (lines.length === 0) return <EmptyBag />;

  const ready = quote.status === "ready" ? quote.quote : null;
  const issueFor = (l: CartLine) => ready?.issues.find((i) => i.productId === l.productId && i.variantId === l.variantId);
  const priced = (l: CartLine) => ready?.lines.find((q) => q.productId === l.productId && q.variantId === l.variantId);
  const blocked = !ready || ready.issues.length > 0;

  return (
    <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:gap-10">
      <section aria-labelledby="bag-items">
        <h2 id="bag-items" className="sr-only">
          Items in your bag
        </h2>
        <ul className="divide-y divide-brand-gold/25 rounded-[24px] border border-brand-gold/30 bg-white/80">
          {lines.map((line) => {
            const issue = issueFor(line);
            const p = priced(line);
            const unit = p?.unitPriceInr ?? line.priceInr;
            const max = Math.max(1, Math.min(MAX_QTY, line.maxQuantity ?? MAX_QTY));
            return (
              <li key={`${line.productId}:${line.variantId}`} className="flex gap-4 p-4 sm:p-5">
                <Link href={productHref(line.productId) ?? "/perfumes"} className={`group/photo relative size-20 shrink-0 overflow-hidden rounded-2xl bg-brand-cream ring-1 ring-brand-gold/30 sm:size-24 ${FOCUS}`}>
                  {line.image ? <Image src={line.image.src} alt={line.image.alt} fill sizes="96px" className="object-cover transition-[scale] duration-500 ease-luxe group-hover/photo:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover/photo:scale-100" /> : null}
                  <span className="sr-only">{line.name}</span>
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={productHref(line.productId) ?? "/perfumes"} className={`font-serif text-[19px] leading-tight font-semibold text-brand-black hover:underline ${FOCUS}`}>
                        {p?.productName ?? line.name}
                      </Link>
                      <p className="mt-0.5 text-[13px] text-brand-text/70">
                        {p ? `${p.productType} · ` : ""}
                        {line.sizeLabel}
                      </p>
                    </div>
                    <p className="shrink-0 text-[15px] font-semibold text-brand-black tabular-nums">{formatInr(unit * line.quantity)}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <LineStepper line={line} max={max} />
                    <button
                      type="button"
                      onClick={() => cart.remove(line.productId, line.variantId)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] text-brand-text/70 hover:text-[#9a3b2b] ${FOCUS}`}
                    >
                      <Trash2 aria-hidden="true" className="size-4" strokeWidth={1.6} />
                      Remove<span className="sr-only"> {line.name} {line.sizeLabel}</span>
                    </button>
                  </div>
                  <p className="mt-2 text-[12.5px] text-brand-text/60 tabular-nums">{formatInr(unit)} each</p>
                  {issue ? (
                    <p role="alert" className="mt-2 rounded-lg bg-[#fbeee9] px-3 py-2 text-[13px] font-medium text-[#9a3b2b]">
                      {issue.message}
                      {issue.code === "insufficient_stock" ? " Please lower the quantity." : " Please remove it to continue."}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        <Link href="/perfumes" className={`mt-2 inline-flex min-h-11 items-center text-[13.5px] font-medium text-brand-black underline decoration-brand-gold underline-offset-4 ${FOCUS}`}>
          Continue shopping
        </Link>
      </section>

      <aside aria-labelledby="bag-summary" className="lg:sticky lg:top-28 lg:self-start">
        <div className="rounded-[24px] border border-brand-gold/40 bg-white/90 p-5 shadow-[0_18px_40px_-30px_rgba(60,45,20,0.5)] sm:p-6">
          <h2 id="bag-summary" className="font-serif text-[24px] font-semibold text-brand-black">
            Order summary
          </h2>
          <p className="mt-1 text-[13px] text-brand-text/65">
            {cartCount(lines)} {cartCount(lines) === 1 ? "item" : "items"}
          </p>
          <div className="mt-5" aria-live="polite">
            {ready ? (
              <SummaryRows subtotalInr={ready.subtotalInr} deliveryInr={ready.deliveryInr} totalInr={ready.totalInr} />
            ) : quote.status === "error" ? (
              <p className="rounded-lg bg-brand-cream px-3 py-2 text-[13.5px] text-brand-text/80">{quote.message}</p>
            ) : (
              <p className="text-[13.5px] text-brand-text/60">Confirming prices…</p>
            )}
          </div>
          <Link
            href="/checkout"
            aria-disabled={blocked && !(quote.status === "error" && quote.unavailable)}
            onClick={(e) => {
              if (blocked && !(quote.status === "error" && quote.unavailable)) e.preventDefault();
            }}
            className={`mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-black px-4 text-[15px] font-semibold text-white transition-colors hover:bg-brand-text aria-disabled:cursor-not-allowed aria-disabled:opacity-45 ${FOCUS}`}
          >
            Proceed to checkout
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
          <p className="mt-3 text-center text-[12.5px] text-brand-text/65">Free delivery on all orders · Secure online payment</p>
        </div>
      </aside>
    </div>
  );
}
